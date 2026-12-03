export const STREAM_MODES = { ON_DEMAND: "On-demand", PROVISIONED: "Provisioned" } as const;
type StreamMode = keyof typeof STREAM_MODES;
export const DEFAULT_STREAM_MODE: StreamMode = "ON_DEMAND";

export const ITERATOR_TYPES = {
  TRIM_HORIZON: "Trim horizon",
  LATEST: "Latest",
  AT_TIMESTAMP: "At timestamp",
} as const;
type IteratorType = keyof typeof ITERATOR_TYPES;
export const DEFAULT_ITERATOR_TYPE: IteratorType = "TRIM_HORIZON";

export const RECORDS_PAGE_SIZE = 50;

// AWS naming rule; Floci accepts invalid names, so the console checks them
export const STREAM_NAME_PATTERN = /^[a-zA-Z0-9_.-]{1,128}$/;
export const STREAM_NAME_MAX_LENGTH = 128;
export const SHARD_COUNT = { min: 1, default: 1 } as const;
export const PARTITION_KEY_MAX_LENGTH = 256;
// Used when Floci omits MaxRecordSizeInKiB: the AWS default of 1 MiB
export const DEFAULT_MAX_RECORD_KIB = 1024;
