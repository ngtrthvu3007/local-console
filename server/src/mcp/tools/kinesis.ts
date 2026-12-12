import type { Shard, StreamDescriptionSummary } from "@aws-sdk/client-kinesis";
import { z } from "zod";
import {
  createStreamSchema,
  dataViewerSchema,
  DEFAULT_ITERATOR_TYPE,
  DEFAULT_STREAM_MODE,
  defaultShardId,
  isShardOpen,
  KINESIS_SERVICE_ID,
  kinesisRoutes,
  type KinesisRecord,
  maxRecordBytes,
  putRecordSchema,
  RECORDS_PAGE_SIZE,
  recordText,
  SHARD_COUNT,
  STREAM_TABS,
  type StreamRow,
} from "@localconsole/core/kinesis";
import { numericText, withTab } from "@localconsole/core/shared";
import { APP_DATA_WARNING, GET_METHOD, LIST_METHOD } from "../constants.ts";
import { pageShape, required, requiredUnlessList, withoutEmpty } from "../input.ts";
import { bulkResult, ok, page, truncateText } from "../result.ts";
import { addStreamTrigger, streamTriggerInput, triggerView } from "../triggers.ts";
import {
  CREATES,
  defineTool,
  DESTROYS,
  READ_ONLY,
  type ToolContext,
  type ToolGroup,
} from "../tool.ts";

const TRIGGERS_METHOD = "triggers";

const streamName = z
  .string()
  .trim()
  .min(1, "Enter a stream name.")
  .describe("Stream name, like clicks.");
const createFields = createStreamSchema.in.shape;
const viewerFields = dataViewerSchema.shape;

const streamUrl = ({ consoleUrl }: ToolContext, name: string) =>
  consoleUrl(kinesisRoutes.stream(name));
const triggersUrl = ({ consoleUrl }: ToolContext, name: string) =>
  consoleUrl(
    withTab(kinesisRoutes.stream(name), STREAM_TABS.lambdaTriggers, STREAM_TABS.dataViewer),
  );

async function streamNamed({ services }: ToolContext, name: string) {
  const stream = await services.kinesis.getStream(name);
  if (!stream) throw new Error(`Stream ${name} not found.`);
  return stream;
}

const streamRow = (row: StreamRow) =>
  withoutEmpty({
    stream: row.name,
    status: row.status,
    mode: row.mode,
    openShards: row.openShards,
    createdAt: row.createdAt,
  });

const shardRow = (shard: Shard) => ({
  shard: shard.ShardId,
  open: isShardOpen(shard),
  hashKeyRange: shard.HashKeyRange,
});

const streamDetails = (stream: StreamDescriptionSummary, shards: Shard[]) =>
  withoutEmpty({
    stream: stream.StreamName,
    arn: stream.StreamARN,
    status: stream.StreamStatus,
    mode: stream.StreamModeDetails?.StreamMode,
    openShards: stream.OpenShardCount,
    retentionHours: stream.RetentionPeriodHours,
    maxRecordBytes: maxRecordBytes(stream),
    createdAt: stream.StreamCreationTimestamp,
    shards: shards.map(shardRow),
  });

const recordView = (record: KinesisRecord) => {
  const { kind, text } = recordText(record.Data);
  const { text: data, truncated } = truncateText(text);

  return {
    ...withoutEmpty({
      sequenceNumber: record.SequenceNumber,
      partitionKey: record.PartitionKey,
      arrivedAt: record.ApproximateArrivalTimestamp,
    }),
    kind,
    data,
    ...(truncated && { truncated }),
  };
};

const readStream = defineTool({
  name: "kinesis_read_stream",
  description:
    "Reads Kinesis data streams. method list: every stream with status, mode and open shards; get: one stream with its shards and the largest record it takes (maxRecordBytes); triggers: the Lambda triggers of the stream. A trigger whose function was deleted still shows: remove it with lambda_delete_trigger and its id.",
  inputSchema: z
    .object({
      method: z.enum([LIST_METHOD, GET_METHOD, TRIGGERS_METHOD]),
      stream: streamName.optional().describe("Stream name. Required for get and triggers."),
      ...pageShape,
    })
    .superRefine(requiredUnlessList("stream")),
  annotations: READ_ONLY,
  handler: async ({ method, stream, limit, nextToken }, context) => {
    const { kinesis, lambda } = context.services;

    if (method === LIST_METHOD) {
      const { items, ...rest } = page(await kinesis.listStreams(), limit, nextToken);

      return ok(
        { ...rest, items: items.map(streamRow) },
        context.consoleUrl(kinesisRoutes.streams),
      );
    }

    const name = required(stream, "stream");
    const details = await streamNamed(context, name);

    if (method === TRIGGERS_METHOD) {
      const mappings = await lambda.listMappings({ sourceArn: details.StreamARN });
      return ok({ triggers: mappings.map(triggerView) }, triggersUrl(context, name));
    }

    return ok(streamDetails(details, await kinesis.listShards(name)), streamUrl(context, name));
  },
});

const readRecord = defineTool({
  name: "kinesis_read_record",
  description: `Reads records of a Kinesis stream shard, like the Data viewer, up to ${RECORDS_PAGE_SIZE} per page. Without nextToken, reads from position: TRIM_HORIZON (oldest), LATEST (only records put after this call) or AT_TIMESTAMP (timestamp). Send nextToken back to read on; no nextToken means you have read everything. An empty first read still returns nextToken, to read records put later. nextToken expires after 5 minutes: then read again from position. Record data enters your context; longer data is cut, with truncated. ${APP_DATA_WARNING}`,
  inputSchema: z.strictObject({
    stream: streamName,
    shard: viewerFields.shardId
      .optional()
      .describe("Shard id, like shardId-000000000000. Default: the first shard."),
    position: viewerFields.position.default(DEFAULT_ITERATOR_TYPE),
    timestamp: viewerFields.timestamp
      .default("")
      .describe("For AT_TIMESTAMP: a date and time, like 2026-11-25T09:00:00Z."),
    nextToken: z.string().optional().describe("From the previous page, sent back as is."),
  }),
  annotations: READ_ONLY,
  handler: async ({ stream, shard, position, timestamp, nextToken }, context) => {
    const { kinesis } = context.services;
    const from =
      nextToken ??
      dataViewerSchema.parse({
        shardId: shard ?? defaultShardId(await kinesis.listShards(stream)) ?? "",
        position,
        timestamp,
      });
    const { records, nextIterator, atEnd } = await kinesis.readRecords(stream, from);

    return ok(
      { records: records.map(recordView), ...(!atEnd && { nextToken: nextIterator }) },
      streamUrl(context, stream),
    );
  },
});

const createStream = defineTool({
  name: "kinesis_create_stream",
  description:
    "Creates a Kinesis data stream, like Create data stream in the console. mode ON_DEMAND (default) or PROVISIONED with shards. Floci makes it active at once.",
  inputSchema: z.strictObject({
    stream: createFields.name.describe("Stream name, like clicks."),
    mode: createFields.mode.default(DEFAULT_STREAM_MODE),
    shards: numericText()
      .prefault(SHARD_COUNT.default)
      .describe(`Number of shards for PROVISIONED, at least ${SHARD_COUNT.min}.`),
  }),
  annotations: CREATES,
  handler: async ({ stream, ...values }, context) => {
    const name = await context.services.kinesis.createStream(
      createStreamSchema.parse({ ...values, name: stream }),
    );

    return ok({ stream: name }, streamUrl(context, name));
  },
});

const putRecord = defineTool({
  name: "kinesis_put_record",
  description:
    "Puts a record into a Kinesis stream, like Put record in the console. data is UTF-8 text, like JSON; records with the same partitionKey go to the same shard, in order.",
  inputSchema: z.strictObject({
    stream: streamName,
    partitionKey: z.string().describe("Partition key, like user-1."),
    data: z.string().describe("Record data, sent as UTF-8 text."),
  }),
  annotations: CREATES,
  handler: async ({ stream, ...values }, context) => {
    const record = putRecordSchema(maxRecordBytes(await streamNamed(context, stream))).parse(
      values,
    );
    const { ShardId, SequenceNumber } = await context.services.kinesis.putRecord(stream, record);

    return ok({ shardId: ShardId, sequenceNumber: SequenceNumber }, streamUrl(context, stream));
  },
});

const addTrigger = defineTool({
  name: "kinesis_add_trigger",
  description:
    'Makes a Lambda function run on the records of a Kinesis stream, like Create trigger in the console. A function can trigger on a stream only once. Example: {"stream":"clicks","function":"count-clicks","batchSize":100}',
  inputSchema: streamTriggerInput({ stream: streamName }),
  annotations: CREATES,
  handler: async ({ stream, ...values }, context) => {
    const { StreamARN = "" } = await streamNamed(context, stream);
    const added = await addStreamTrigger(context, values, { source: "kinesis", stream: StreamARN });

    return ok({ stream, ...added }, triggersUrl(context, stream));
  },
});

const deleteStream = defineTool({
  name: "kinesis_delete_stream",
  description:
    "Deletes Kinesis streams with their records. Floci keeps the Lambda triggers of a deleted stream: streamsWithTriggers lists the streams that had some, remove them with lambda_delete_trigger (ids from kinesis_read_stream method triggers before deleting, or lambda_read_function).",
  inputSchema: z.strictObject({ streams: z.array(streamName).min(1) }),
  annotations: DESTROYS,
  handler: async ({ streams }, context) => {
    const { kinesis } = context.services;
    const streamsWithTriggers = await kinesis.listStreamsWithTriggers(
      (await kinesis.listStreams()).filter((row) => streams.includes(row.name)),
    );

    return bulkResult(
      await kinesis.deleteStreams(streams),
      context.consoleUrl(kinesisRoutes.streams),
      withoutEmpty({ streamsWithTriggers }),
    );
  },
});

export const KINESIS_TOOLS: ToolGroup = {
  id: KINESIS_SERVICE_ID,
  tools: [readStream, readRecord, createStream, putRecord, addTrigger, deleteStream],
};
