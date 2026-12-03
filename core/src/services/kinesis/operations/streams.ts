import {
  CreateStreamCommand,
  DeleteStreamCommand,
  DescribeStreamSummaryCommand,
  ListShardsCommand,
  PutRecordCommand,
  paginateListStreams,
  type KinesisClient,
  type Shard,
} from "@aws-sdk/client-kinesis";
import { orEmptyWhenNotFound } from "#shared/aws/errors.ts";
import { allPages, collectPages } from "#shared/aws/pagination.ts";
import { runEach } from "#shared/utils/bulk.ts";
import type { NewStream } from "#services/kinesis/schemas.ts";

export interface StreamRow {
  name: string;
  arn: string;
  status?: string;
  mode?: string;
  openShards?: number;
  createdAt?: Date;
}

// ListStreams has no shard count; Floci holds few streams, so describe each in parallel
export async function listStreams(kinesis: KinesisClient): Promise<StreamRow[]> {
  const summaries = await collectPages(
    paginateListStreams({ client: kinesis }, {}),
    (page) => page.StreamSummaries,
  );

  return Promise.all(
    summaries.map(async (summary) => {
      const { StreamDescriptionSummary } = await kinesis.send(
        new DescribeStreamSummaryCommand({ StreamName: summary.StreamName }),
      );
      return {
        name: summary.StreamName ?? "",
        arn: summary.StreamARN ?? "",
        status: summary.StreamStatus,
        mode: summary.StreamModeDetails?.StreamMode,
        openShards: StreamDescriptionSummary?.OpenShardCount,
        createdAt: summary.StreamCreationTimestamp,
      };
    }),
  );
}

// null = not found. Floci returns ResourceNotFoundException with HTTP 400
export const getStream = (kinesis: KinesisClient, name: string) =>
  orEmptyWhenNotFound(
    async () =>
      (await kinesis.send(new DescribeStreamSummaryCommand({ StreamName: name })))
        .StreamDescriptionSummary ?? null,
    null,
  );

// Later ListShards pages take only NextToken; AWS errors if StreamName is sent too
export const listShards = (kinesis: KinesisClient, name: string) =>
  allPages<Shard>(async (nextToken) => {
    const page = await kinesis.send(
      new ListShardsCommand(nextToken ? { NextToken: nextToken } : { StreamName: name }),
    );
    return { items: page.Shards ?? [], nextToken: page.NextToken };
  });

export async function createStream(kinesis: KinesisClient, stream: NewStream) {
  await kinesis.send(
    new CreateStreamCommand({
      StreamName: stream.name,
      StreamModeDetails: { StreamMode: stream.mode },
      // On-demand streams split shards themselves; AWS rejects ShardCount for them
      ShardCount: stream.mode === "PROVISIONED" ? stream.shards : undefined,
    }),
  );
  return stream.name;
}

export const putRecord = (
  kinesis: KinesisClient,
  stream: string,
  { partitionKey, data }: { partitionKey: string; data: string },
) =>
  kinesis.send(
    new PutRecordCommand({
      StreamName: stream,
      PartitionKey: partitionKey,
      Data: new TextEncoder().encode(data),
    }),
  );

export const deleteStreams = (kinesis: KinesisClient, names: readonly string[]) =>
  runEach(
    names,
    String,
    // AWS refuses to delete a stream that still has (enhanced fan-out) consumers unless this flag is set
    (name) =>
      kinesis.send(new DeleteStreamCommand({ StreamName: name, EnforceConsumerDeletion: true })),
  );
