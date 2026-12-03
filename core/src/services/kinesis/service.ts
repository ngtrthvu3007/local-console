import type { KinesisClient } from "@aws-sdk/client-kinesis";
import type { LambdaService } from "#services/lambda/service.ts";
import { bindClient } from "#shared/utils/bindClient.ts";
import { readRecords } from "./operations/records.ts";
import {
  createStream,
  deleteStreams,
  getStream,
  listShards,
  listStreams,
  putRecord,
  type StreamRow,
} from "./operations/streams.ts";

interface KinesisDeps {
  lambda: LambdaService;
}

export const createKinesisService = (kinesis: KinesisClient, deps: KinesisDeps) => ({
  ...bindClient(kinesis, {
    listStreams,
    getStream,
    listShards,
    createStream,
    putRecord,
    deleteStreams,
    readRecords,
  }),
  // Floci giữ trigger của stream đã xóa (spec 7 #11): cảnh báo trước khi xóa
  listStreamsWithTriggers: async (streams: readonly Pick<StreamRow, "name" | "arn">[]) => {
    const checks = await Promise.all(
      streams.map(async (stream) =>
        (await deps.lambda.hasMappings(stream.arn)) ? [stream.name] : [],
      ),
    );
    return checks.flat();
  },
});
