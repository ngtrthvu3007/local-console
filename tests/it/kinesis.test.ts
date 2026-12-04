import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { strToU8 } from "fflate";
import {
  CreateStreamCommand,
  DeleteStreamCommand,
  DescribeStreamSummaryCommand,
  GetRecordsCommand,
  GetShardIteratorCommand,
  type GetShardIteratorCommandInput,
  KinesisClient,
  ListStreamsCommand,
  PutRecordCommand,
} from "@aws-sdk/client-kinesis";
import {
  CreateEventSourceMappingCommand,
  DeleteEventSourceMappingCommand,
  DeleteFunctionCommand,
  LambdaClient,
  ListEventSourceMappingsCommand,
  UpdateEventSourceMappingCommand,
} from "@aws-sdk/client-lambda";
import {
  CloudWatchLogsClient,
  DeleteLogGroupCommand,
  FilterLogEventsCommand,
} from "@aws-sdk/client-cloudwatch-logs";
// Available through every AWS SDK client (shared dependency), not declared in package.json
import { NodeHttpHandler } from "@smithy/node-http-handler";
import {
  FUNCTION_TIMEOUT_SECONDS,
  consoleConfig,
  createTestFunction,
  uniqueName,
  viaConsole,
  waitFor,
} from "./helpers.ts";

const HTTP_BAD_REQUEST = 400;
const PROVISIONED_SHARDS = 2;
const TRIGGER_BATCH_SIZE = 2;
// Trigger disabled: if the function hasn't run after this long, it won't
const DISABLED_QUIET_MS = 10_000;
const BATCH_MARKER = "LC_IT_KINESIS_BATCH";
// Floci on-demand streams have one shard
const FIRST_SHARD = "shardId-000000000000";
const PAGE_LIMIT = 2;
const ARRIVAL_PRECISION_MS = 1;

const CONSUMER_SOURCE = `
export const handler = async (event) => {
  console.log("${BATCH_MARKER}", JSON.stringify(event.Records.map((record) =>
    Buffer.from(record.kinesis.data, "base64").toString("utf8"))));
};`;

let kinesis: KinesisClient;
let lambda: LambdaClient;
let logs: CloudWatchLogsClient;
const onDemand = uniqueName("kinesis");
const provisioned = uniqueName("kinesis-prov");
const triggered = uniqueName("kinesis-trig");
const consumer = uniqueName("kinesis-fn");
let mappingId = "";

const streamArn = async (name: string) =>
  (await kinesis.send(new DescribeStreamSummaryCommand({ StreamName: name })))
    .StreamDescriptionSummary?.StreamARN ?? "";

const putRecord = (data: string) =>
  kinesis.send(
    new PutRecordCommand({ StreamName: triggered, PartitionKey: "pk", Data: strToU8(data) }),
  );

const batches = async (): Promise<string[][]> =>
  (
    (
      await logs.send(
        new FilterLogEventsCommand({
          logGroupName: `/aws/lambda/${consumer}`,
          filterPattern: BATCH_MARKER,
        }),
      )
    ).events ?? []
  ).map((entry) => {
    const message = entry.message ?? "";
    return JSON.parse(message.slice(message.indexOf("[")));
  });

const waitForRecords = (description: string, data: string) =>
  waitFor(description, async () => {
    const found = await batches().catch(() => []);
    return found.some((batch) => batch.includes(data)) ? found : undefined;
  });

beforeAll(async () => {
  const config = viaConsole((await consoleConfig()).region);
  // The Node Kinesis SDK defaults to HTTP/2; the console's /aws proxy only speaks HTTP/1.1 (calling Floci directly works)
  kinesis = new KinesisClient({ ...config, requestHandler: new NodeHttpHandler() });
  lambda = new LambdaClient(config);
  logs = new CloudWatchLogsClient(config);

  await kinesis.send(
    new CreateStreamCommand({
      StreamName: onDemand,
      StreamModeDetails: { StreamMode: "ON_DEMAND" },
    }),
  );
  for (const [name, shards] of [
    [provisioned, PROVISIONED_SHARDS],
    [triggered, 1],
  ] as const) {
    await kinesis.send(
      new CreateStreamCommand({
        StreamName: name,
        ShardCount: shards,
        StreamModeDetails: { StreamMode: "PROVISIONED" },
      }),
    );
  }
});

afterAll(async () => {
  if (mappingId)
    await lambda
      .send(new DeleteEventSourceMappingCommand({ UUID: mappingId }))
      .catch(() => undefined);
  await lambda.send(new DeleteFunctionCommand({ FunctionName: consumer })).catch(() => undefined);
  await logs
    .send(new DeleteLogGroupCommand({ logGroupName: `/aws/lambda/${consumer}` }))
    .catch(() => undefined);
  for (const name of [onDemand, provisioned, triggered]) {
    await kinesis
      .send(new DeleteStreamCommand({ StreamName: name, EnforceConsumerDeletion: true }))
      .catch(() => undefined);
  }
});

const openShards = async (name: string) =>
  (await kinesis.send(new DescribeStreamSummaryCommand({ StreamName: name })))
    .StreamDescriptionSummary?.OpenShardCount;

describe("streams", () => {
  it("lists both streams with their capacity mode", async () => {
    const { StreamSummaries = [] } = await kinesis.send(new ListStreamsCommand({}));
    const modes = Object.fromEntries(
      StreamSummaries.map((stream) => [stream.StreamName, stream.StreamModeDetails?.StreamMode]),
    );
    expect(modes[onDemand]).toBe("ON_DEMAND");
    expect(modes[provisioned]).toBe("PROVISIONED");
  });

  it("counts open shards in the summary", async () => {
    expect(await openShards(onDemand)).toBe(1);
    expect(await openShards(provisioned)).toBe(PROVISIONED_SHARDS);
  });

  it("rejects a duplicate name", async () => {
    await expect(
      kinesis.send(
        new CreateStreamCommand({
          StreamName: onDemand,
          StreamModeDetails: { StreamMode: "ON_DEMAND" },
        }),
      ),
    ).rejects.toMatchObject({ name: "ResourceInUseException" });
  });

  // 400, not 404: the browser logs console.error, so E2E doesn't open missing streams
  it("answers a missing stream with ResourceNotFoundException and HTTP 400", async () => {
    await expect(
      kinesis.send(new DescribeStreamSummaryCommand({ StreamName: uniqueName("kinesis-missing") })),
    ).rejects.toMatchObject({
      name: "ResourceNotFoundException",
      $metadata: { httpStatusCode: HTTP_BAD_REQUEST },
    });
  });
});

describe("records", () => {
  const put = (data: string) =>
    kinesis.send(
      new PutRecordCommand({ StreamName: onDemand, PartitionKey: "pk", Data: strToU8(data) }),
    );

  const iterator = async (
    type: "TRIM_HORIZON" | "LATEST" | "AT_TIMESTAMP" | "AT_SEQUENCE_NUMBER",
    position: Pick<GetShardIteratorCommandInput, "Timestamp" | "StartingSequenceNumber"> = {},
  ) =>
    (
      await kinesis.send(
        new GetShardIteratorCommand({
          StreamName: onDemand,
          ShardId: FIRST_SHARD,
          ShardIteratorType: type,
          ...position,
        }),
      )
    ).ShardIterator ?? "";

  const strFromBytes = (bytes?: Uint8Array) => new TextDecoder().decode(bytes);

  const read = async (shardIterator: string) => {
    const { Records = [], NextShardIterator } = await kinesis.send(
      new GetRecordsCommand({ ShardIterator: shardIterator, Limit: PAGE_LIMIT }),
    );
    return {
      data: Records.map((record) => strFromBytes(record.Data)),
      arrivals: Records.map((record) => record.ApproximateArrivalTimestamp),
      next: NextShardIterator,
    };
  };

  it("pages from Trim horizon with Limit and NextShardIterator", async () => {
    for (const data of ["p1", "p2", "p3"]) await put(data);

    const first = await read(await iterator("TRIM_HORIZON"));
    expect(first.data).toEqual(["p1", "p2"]);
    const second = await read(first.next ?? "");
    expect(second.data).toEqual(["p3"]);
    // Even after the last record there's an iterator to keep reading
    const third = await read(second.next ?? "");
    expect(third.data).toEqual([]);
    expect(third.next).toBeTruthy();
  });

  // The console leaves Next records enabled after an empty Latest read
  it("reads nothing from Latest, then the records put after it", async () => {
    const latest = await read(await iterator("LATEST"));
    expect(latest.data).toEqual([]);

    await put("after-latest");
    expect((await read(latest.next ?? "")).data).toEqual(["after-latest"]);
  });

  it("reads from a timestamp only the records that arrived after it", async () => {
    const { SequenceNumber } = await put("before-timestamp");
    const {
      arrivals: [arrival],
    } = await read(
      await iterator("AT_SEQUENCE_NUMBER", { StartingSequenceNumber: SequenceNumber }),
    );
    const since = new Date(Number(arrival) + ARRIVAL_PRECISION_MS);

    await put("after-timestamp");
    const { data } = await read(await iterator("AT_TIMESTAMP", { Timestamp: since }));
    expect(data).toEqual(["after-timestamp"]);
  });
});

// The steps build on each other: same function, trigger and stream
describe("Lambda trigger", () => {
  it("delivers records put before the trigger from Trim horizon, in batches", async () => {
    for (const data of ["r1", "r2", "r3"]) await putRecord(data);

    await createTestFunction(lambda, {
      name: consumer,
      source: CONSUMER_SOURCE,
      timeout: FUNCTION_TIMEOUT_SECONDS,
    });
    mappingId =
      (
        await lambda.send(
          new CreateEventSourceMappingCommand({
            FunctionName: consumer,
            EventSourceArn: await streamArn(triggered),
            StartingPosition: "TRIM_HORIZON",
            BatchSize: TRIGGER_BATCH_SIZE,
          }),
        )
      ).UUID ?? "";

    const found = await waitForRecords("records r1–r3", "r3");
    expect(found.flat()).toEqual(expect.arrayContaining(["r1", "r2", "r3"]));
    expect(Math.max(...found.map((batch) => batch.length))).toBe(TRIGGER_BATCH_SIZE);
  });

  it("lists the trigger by the stream ARN only", async () => {
    const byStream = await lambda.send(
      new ListEventSourceMappingsCommand({ EventSourceArn: await streamArn(triggered) }),
    );
    const byOther = await lambda.send(
      new ListEventSourceMappingsCommand({ EventSourceArn: await streamArn(provisioned) }),
    );
    expect(byStream.EventSourceMappings?.map((mapping) => mapping.UUID)).toEqual([mappingId]);
    expect(byOther.EventSourceMappings).toEqual([]);
  });

  it("holds records while disabled and delivers them once enabled", async () => {
    await lambda.send(new UpdateEventSourceMappingCommand({ UUID: mappingId, Enabled: false }));
    await putRecord("r-held");
    await new Promise((resolve) => setTimeout(resolve, DISABLED_QUIET_MS));
    expect((await batches()).flat()).not.toContain("r-held");

    await lambda.send(new UpdateEventSourceMappingCommand({ UUID: mappingId, Enabled: true }));
    await waitForRecords("held record after enabling", "r-held");
  });

  // Floci doesn't remove triggers along with their stream: the console warns on delete, the link shows "(not found)"
  it("keeps the trigger after its stream is deleted", async () => {
    const arn = await streamArn(triggered);
    await kinesis.send(
      new DeleteStreamCommand({ StreamName: triggered, EnforceConsumerDeletion: true }),
    );
    const { EventSourceMappings = [] } = await lambda.send(
      new ListEventSourceMappingsCommand({ FunctionName: consumer }),
    );
    expect(EventSourceMappings.map((mapping) => mapping.EventSourceArn)).toContain(arn);
  });
});
