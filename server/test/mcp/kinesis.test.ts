import { describe, expect, it } from "vitest";
import { DEFAULT_GROUPS, MCP_MAX_TEXT_CHARS } from "../../src/mcp/constants.ts";
import { KINESIS_TOOLS } from "../../src/mcp/tools/kinesis.ts";
import { toolKit } from "./toolKit.ts";

const { tool, namesWith, messagesOf, run } = toolKit(KINESIS_TOOLS);

const STREAM_ARN = "arn:aws:kinesis:us-east-1:000000000000:stream/clicks";
const FIRST_SHARD = "shardId-000000000000";
const CLICKS = {
  StreamName: "clicks",
  StreamARN: STREAM_ARN,
  StreamStatus: "ACTIVE",
  StreamModeDetails: { StreamMode: "ON_DEMAND" },
  OpenShardCount: 1,
  RetentionPeriodHours: 24,
  MaxRecordSizeInKiB: 1,
};
const SHARDS = [
  { ShardId: FIRST_SHARD, SequenceNumberRange: { StartingSequenceNumber: "1" } },
  { ShardId: "shardId-000000000001", SequenceNumberRange: { StartingSequenceNumber: "2" } },
];
const bytes = (text: string) => new TextEncoder().encode(text);

const fakeKinesis = (overrides: object = {}) => ({
  listStreams: async () => [
    { name: "clicks", arn: STREAM_ARN, status: "ACTIVE", mode: "ON_DEMAND", openShards: 1 },
  ],
  getStream: async (name: string) => (name === "clicks" ? CLICKS : null),
  listShards: async () => SHARDS,
  ...overrides,
});

describe("Kinesis tools", () => {
  it("has the 6 tools of the spec", () => {
    expect(KINESIS_TOOLS.tools.map((item) => item.name)).toEqual([
      "kinesis_read_stream",
      "kinesis_read_record",
      "kinesis_create_stream",
      "kinesis_put_record",
      "kinesis_add_trigger",
      "kinesis_delete_stream",
    ]);
  });

  it("is not a default group", () => {
    expect(DEFAULT_GROUPS).not.toContain(KINESIS_TOOLS.id);
  });

  it("marks the read and destructive tools", () => {
    expect(namesWith("readOnlyHint")).toEqual(["kinesis_read_stream", "kinesis_read_record"]);
    expect(namesWith("destructiveHint")).toEqual(["kinesis_delete_stream"]);
  });

  it("needs a stream unless method is list", () => {
    expect(messagesOf("kinesis_read_stream", { method: "get" })).toEqual([
      'Enter stream for method "get".',
    ]);
    expect(messagesOf("kinesis_read_stream", { method: "list" })).toBeUndefined();
  });

  it("lists streams", async () => {
    const result = await run("kinesis_read_stream", { method: "list" }, { kinesis: fakeKinesis() });

    expect(result.structuredContent).toMatchObject({
      items: [{ stream: "clicks", status: "ACTIVE", mode: "ON_DEMAND", openShards: 1 }],
      consoleUrl: "/kinesis/streams",
    });
  });

  it("gets a stream with its shards and record size limit", async () => {
    const result = await run(
      "kinesis_read_stream",
      { method: "get", stream: "clicks" },
      { kinesis: fakeKinesis() },
    );

    expect(result.structuredContent).toMatchObject({
      stream: "clicks",
      arn: STREAM_ARN,
      retentionHours: 24,
      maxRecordBytes: 1024,
      shards: [
        { shard: FIRST_SHARD, open: true },
        { shard: "shardId-000000000001", open: true },
      ],
      consoleUrl: "/kinesis/streams/clicks",
    });
  });

  it("says when a stream doesn't exist", async () => {
    const result = await run(
      "kinesis_read_stream",
      { method: "get", stream: "nope" },
      { kinesis: fakeKinesis() },
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe("Stream nope not found.");
  });

  it("lists the triggers with the id lambda_delete_trigger takes", async () => {
    const sourceArns: unknown[] = [];
    const result = await run(
      "kinesis_read_stream",
      { method: "triggers", stream: "clicks" },
      {
        kinesis: fakeKinesis(),
        lambda: {
          listMappings: async ({ sourceArn }: { sourceArn: string }) => {
            sourceArns.push(sourceArn);
            return [
              {
                UUID: "u-1",
                FunctionArn: "arn:aws:lambda:us-east-1:000000000000:function:count-clicks",
                State: "Enabled",
                BatchSize: 100,
              },
            ];
          },
        },
      },
    );

    expect(sourceArns).toEqual([STREAM_ARN]);
    expect(result.structuredContent?.triggers).toEqual([
      { id: "mapping:u-1", function: "count-clicks", state: "Enabled", batchSize: 100 },
    ]);
    expect(result.structuredContent?.consoleUrl).toBe(
      "/kinesis/streams/clicks?tab=lambda-triggers",
    );
  });

  it("reads the first shard when none is sent and returns nextToken until the end", async () => {
    const reads: unknown[] = [];
    const kinesis = fakeKinesis({
      readRecords: async (_stream: string, from: unknown) => {
        reads.push(from);
        return {
          fresh: true,
          records: [
            {
              SequenceNumber: "1",
              PartitionKey: "user-1",
              ApproximateArrivalTimestamp: new Date("2026-12-12T10:00:00Z"),
              Data: bytes('{ "n": 1 }'),
            },
            { SequenceNumber: "2", PartitionKey: "user-1", Data: bytes("hello") },
            { SequenceNumber: "3", PartitionKey: "user-1", Data: new Uint8Array([0xff, 0xfe]) },
          ],
          nextIterator: "iterator-2",
          atEnd: false,
        };
      },
    });

    const result = await run("kinesis_read_record", { stream: "clicks" }, { kinesis });

    expect(reads).toEqual([{ shardId: FIRST_SHARD, position: "TRIM_HORIZON", timestamp: "" }]);
    expect(result.structuredContent).toEqual({
      records: [
        {
          sequenceNumber: "1",
          partitionKey: "user-1",
          arrivedAt: "2026-12-12T10:00:00.000Z",
          kind: "json",
          data: '{"n":1}',
        },
        { sequenceNumber: "2", partitionKey: "user-1", kind: "text", data: "hello" },
        { sequenceNumber: "3", partitionKey: "user-1", kind: "binary", data: "Binary (2 bytes)" },
      ],
      nextToken: "iterator-2",
      consoleUrl: "/kinesis/streams/clicks",
    });
  });

  it("reads on from nextToken, and has no nextToken at the end", async () => {
    const reads: unknown[] = [];
    const kinesis = fakeKinesis({
      readRecords: async (_stream: string, from: unknown) => {
        reads.push(from);
        return { fresh: false, records: [], nextIterator: "iterator-3", atEnd: true };
      },
    });

    const result = await run(
      "kinesis_read_record",
      { stream: "clicks", nextToken: "iterator-2" },
      { kinesis },
    );

    expect(reads).toEqual(["iterator-2"]);
    expect(result.structuredContent).toEqual({
      records: [],
      consoleUrl: "/kinesis/streams/clicks",
    });
  });

  it("cuts long record data and says so", async () => {
    const kinesis = fakeKinesis({
      readRecords: async () => ({
        fresh: true,
        records: [{ SequenceNumber: "1", Data: bytes("x".repeat(MCP_MAX_TEXT_CHARS + 1)) }],
        atEnd: true,
      }),
    });

    const result = await run("kinesis_read_record", { stream: "clicks" }, { kinesis });
    const [record] = result.structuredContent!.records;

    expect(record.data).toHaveLength(MCP_MAX_TEXT_CHARS);
    expect(record.truncated).toBe(true);
  });

  it("needs a timestamp for AT_TIMESTAMP", async () => {
    const result = await run(
      "kinesis_read_record",
      { stream: "clicks", position: "AT_TIMESTAMP" },
      { kinesis: fakeKinesis({ readRecords: async () => ({ records: [], atEnd: true }) }) },
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Enter a date and time");
  });

  it("warns that record data enters the context", () => {
    expect(tool("kinesis_read_record").description).toContain("context");
  });

  it("creates an on-demand stream by default and a provisioned one with shards", async () => {
    const created: unknown[] = [];
    const kinesis = {
      createStream: async (stream: { name: string }) => {
        created.push(stream);
        return stream.name;
      },
    };

    const onDemand = await run("kinesis_create_stream", { stream: "clicks" }, { kinesis });
    await run(
      "kinesis_create_stream",
      { stream: "orders", mode: "PROVISIONED", shards: 2 },
      { kinesis },
    );

    expect(created).toEqual([
      { name: "clicks", mode: "ON_DEMAND", shards: 1 },
      { name: "orders", mode: "PROVISIONED", shards: 2 },
    ]);
    expect(onDemand.structuredContent).toEqual({
      stream: "clicks",
      consoleUrl: "/kinesis/streams/clicks",
    });
  });

  it("refuses what the create form refuses", async () => {
    expect(messagesOf("kinesis_create_stream", { stream: "bad name!" })).toHaveLength(1);

    const result = await run(
      "kinesis_create_stream",
      { stream: "orders", mode: "PROVISIONED", shards: 0 },
      { kinesis: { createStream: async () => "orders" } },
    );
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Enter a whole number of at least 1.");
  });

  it("puts a record and returns its shard and sequence number", async () => {
    const sent: unknown[] = [];
    const kinesis = fakeKinesis({
      putRecord: async (stream: string, record: unknown) => {
        sent.push([stream, record]);
        return { ShardId: FIRST_SHARD, SequenceNumber: "49" };
      },
    });

    const result = await run(
      "kinesis_put_record",
      { stream: "clicks", partitionKey: "user-1", data: { n: 1 } },
      { kinesis },
    );
    await run(
      "kinesis_put_record",
      { stream: "clicks", partitionKey: "user-1", data: "plain text" },
      { kinesis },
    );

    expect(sent).toEqual([
      ["clicks", { partitionKey: "user-1", data: '{"n":1}' }],
      ["clicks", { partitionKey: "user-1", data: "plain text" }],
    ]);
    expect(result.structuredContent).toEqual({
      shardId: FIRST_SHARD,
      sequenceNumber: "49",
      consoleUrl: "/kinesis/streams/clicks",
    });
  });

  it("refuses a record over the stream's size limit before sending it", async () => {
    const sent: unknown[] = [];
    const kinesis = fakeKinesis({
      putRecord: async (...args: unknown[]) => sent.push(args),
    });

    const result = await run(
      "kinesis_put_record",
      { stream: "clicks", partitionKey: "user-1", data: "x".repeat(1025) },
      { kinesis },
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Must be at most 1024 bytes.");
    expect(sent).toEqual([]);
  });

  it("adds a trigger with the stream's ARN and the function from getFunction", async () => {
    const added: unknown[] = [];
    const result = await run(
      "kinesis_add_trigger",
      { stream: "clicks", function: "count-clicks", batchSize: 50 },
      {
        kinesis: fakeKinesis(),
        lambda: {
          getFunction: async () => ({
            Configuration: {
              FunctionName: "count-clicks",
              FunctionArn: "arn:aws:lambda:us-east-1:000000000000:function:count-clicks",
            },
          }),
        },
        lambdaTriggers: {
          addTrigger: async (...args: unknown[]) => {
            added.push(args);
            return { UUID: "u-1" };
          },
        },
      },
    );

    expect(added).toEqual([
      [
        {
          name: "count-clicks",
          arn: "arn:aws:lambda:us-east-1:000000000000:function:count-clicks",
        },
        expect.objectContaining({ source: "kinesis", stream: STREAM_ARN, batchSize: "50" }),
      ],
    ]);
    expect(result.structuredContent).toEqual({
      stream: "clicks",
      function: "count-clicks",
      id: "mapping:u-1",
      consoleUrl: "/kinesis/streams/clicks?tab=lambda-triggers",
    });
  });

  it("deletes streams and names the ones whose triggers Floci keeps", async () => {
    const checked: unknown[] = [];
    const kinesis = fakeKinesis({
      listStreamsWithTriggers: async (streams: unknown[]) => {
        checked.push(...streams);
        return ["clicks"];
      },
      deleteStreams: async (names: string[]) => ({ count: names.length, failures: [] }),
    });

    const result = await run("kinesis_delete_stream", { streams: ["clicks", "nope"] }, { kinesis });

    expect(checked).toEqual([expect.objectContaining({ name: "clicks", arn: STREAM_ARN })]);
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toEqual({
      count: 1,
      failures: ["nope: Stream nope not found."],
      note: "The others are done.",
      streamsWithTriggers: ["clicks"],
      consoleUrl: "/kinesis/streams",
    });
  });
});
