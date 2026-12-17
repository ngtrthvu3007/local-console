import { describe, expect, it } from "vitest";
import {
  PARTITION_KEY_MAX_LENGTH,
  SHARD_COUNT,
  STREAM_NAME_MAX_LENGTH,
} from "#services/kinesis/constants.ts";
import {
  createStreamSchema,
  dataViewerSchema,
  putRecordSchema,
} from "#services/kinesis/schemas.ts";

const NAME_ERROR = `Use 1–${STREAM_NAME_MAX_LENGTH} letters, numbers, underscores (_), periods (.) or hyphens (-).`;
const SHARDS_ERROR = `Enter a whole number of at least ${SHARD_COUNT.min}.`;
const TIMESTAMP_ERROR = "Enter a date and time, e.g. 2026-11-25 09:00:00.";
const MAX_BYTES = 4;

const issues = (result: { error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
  result.error?.issues.map(({ path, message }) => ({ path: path.join("."), message })) ?? [];

describe("createStreamSchema", () => {
  const stream = { name: "orders.events_1-a", mode: "ON_DEMAND", shards: "1" };

  it("accepts AWS stream names, trimmed, up to the length limit", () => {
    expect(createStreamSchema.parse({ ...stream, name: " a " }).name).toBe("a");
    expect(createStreamSchema.safeParse(stream).success).toBe(true);
    expect(
      createStreamSchema.safeParse({ ...stream, name: "a".repeat(STREAM_NAME_MAX_LENGTH) }).success,
    ).toBe(true);
  });

  it.each(["", "bad name", "bad/name", "a".repeat(STREAM_NAME_MAX_LENGTH + 1)])(
    "rejects the stream name %j",
    (name) => {
      expect(issues(createStreamSchema.safeParse({ ...stream, name }))).toEqual([
        { path: "name", message: NAME_ERROR },
      ]);
    },
  );

  it("rejects an unknown mode", () => {
    expect(createStreamSchema.safeParse({ ...stream, mode: "AUTO" }).success).toBe(false);
  });

  it("checks the shard count only for provisioned streams", () => {
    expect(createStreamSchema.safeParse({ ...stream, shards: "0" }).success).toBe(true);
    expect(createStreamSchema.parse({ ...stream, mode: "PROVISIONED", shards: " 3 " }).shards).toBe(
      3,
    );
  });

  it.each(["", "0", "1.5", "abc"])("rejects %j shards for a provisioned stream", (shards) => {
    expect(
      issues(createStreamSchema.safeParse({ ...stream, mode: "PROVISIONED", shards })),
    ).toEqual([{ path: "shards", message: SHARDS_ERROR }]);
  });

  it("turns the shard count into a number", () => {
    expect(createStreamSchema.parse({ ...stream, shards: "2" })).toEqual({ ...stream, shards: 2 });
  });
});

describe("putRecordSchema", () => {
  const schema = putRecordSchema(MAX_BYTES);

  it("accepts a partition key up to its limit and data up to the byte limit", () => {
    expect(
      schema.safeParse({ partitionKey: "k".repeat(PARTITION_KEY_MAX_LENGTH), data: "éé" }).success,
    ).toBe(true);
  });

  it("needs a partition key within the limit", () => {
    expect(issues(schema.safeParse({ partitionKey: "", data: "a" }))).toEqual([
      { path: "partitionKey", message: "Enter a partition key." },
    ]);
    expect(
      issues(
        schema.safeParse({ partitionKey: "k".repeat(PARTITION_KEY_MAX_LENGTH + 1), data: "a" }),
      ),
    ).toEqual([
      { path: "partitionKey", message: `Must be at most ${PARTITION_KEY_MAX_LENGTH} characters.` },
    ]);
  });

  it("needs data within the byte limit, counted in UTF-8", () => {
    expect(issues(schema.safeParse({ partitionKey: "k", data: "" }))).toEqual([
      { path: "data", message: "Enter the data." },
    ]);
    expect(issues(schema.safeParse({ partitionKey: "k", data: "ééa" }))).toEqual([
      { path: "data", message: `Must be at most ${MAX_BYTES} bytes.` },
    ]);
  });
});

describe("dataViewerSchema", () => {
  const view = { shardId: "shardId-000000000000", position: "LATEST", timestamp: "" };

  it("needs a shard and a known position", () => {
    expect(issues(dataViewerSchema.safeParse({ ...view, shardId: "" }))).toEqual([
      { path: "shardId", message: "Choose a shard." },
    ]);
    expect(dataViewerSchema.safeParse({ ...view, position: "AFTER_SEQUENCE_NUMBER" }).success).toBe(
      false,
    );
  });

  it("ignores the timestamp unless the position is At timestamp", () => {
    expect(dataViewerSchema.safeParse({ ...view, timestamp: "not a date" }).success).toBe(true);
    expect(dataViewerSchema.safeParse({ ...view, position: "TRIM_HORIZON" }).success).toBe(true);
  });

  it("needs a valid, trimmed date and time for At timestamp", () => {
    const at = { ...view, position: "AT_TIMESTAMP" };
    expect(dataViewerSchema.parse({ ...at, timestamp: " 2026-11-25 20:37:58 " }).timestamp).toBe(
      "2026-11-25 20:37:58",
    );
    expect(issues(dataViewerSchema.safeParse(at))).toEqual([
      { path: "timestamp", message: TIMESTAMP_ERROR },
    ]);
    expect(issues(dataViewerSchema.safeParse({ ...at, timestamp: "not a date" }))).toEqual([
      { path: "timestamp", message: TIMESTAMP_ERROR },
    ]);
  });
});
