import { fillPath, servicePath } from "#shared/utils/paths.ts";

export const KINESIS_SERVICE_ID = "kinesis";

export const STREAM_TABS = {
  dataViewer: "data-viewer",
  configuration: "configuration",
  lambdaTriggers: "lambda-triggers",
} as const;

export const KINESIS_ROUTE_PATTERNS = {
  streams: "streams",
  createStream: "streams/create",
  stream: "streams/:streamName",
} as const;

const fullPath = servicePath(KINESIS_SERVICE_ID);

export const kinesisRoutes = {
  streams: fullPath(KINESIS_ROUTE_PATTERNS.streams),
  createStream: fullPath(KINESIS_ROUTE_PATTERNS.createStream),
  stream: (streamName: string) => fillPath(fullPath(KINESIS_ROUTE_PATTERNS.stream), { streamName }),
};
