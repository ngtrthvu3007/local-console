import { gzipSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import { GetRecordsCommand, KinesisClient } from "@aws-sdk/client-kinesis";
import { NOT_AVAILABLE } from "#shared/constants.ts";
import { DEFAULT_MAX_RECORD_KIB, STREAM_MODES } from "#services/kinesis/constants.ts";
import { readRecords } from "#services/kinesis/operations/records.ts";
import {
  defaultShardId,
  gunzipIfGzip,
  isShardOpen,
  maxRecordBytes,
  recordText,
  streamModeLabel,
  streamNameOfArn,
} from "#services/kinesis/recordData.ts";

const bytes = (text: string) => new TextEncoder().encode(text);

describe("recordText", () => {
  it("shows nothing for a record without data", () => {
    expect(recordText(undefined)).toEqual({ kind: "text", text: "" });
    expect(recordText(new Uint8Array())).toEqual({ kind: "text", text: "" });
  });

  it("shows bytes that are not UTF-8 as binary with their size", () => {
    expect(recordText(new Uint8Array([0xff, 0xfe, 0x00]))).toEqual({
      kind: "binary",
      text: "Binary (3 bytes)",
    });
  });

  it("shows JSON objects and arrays on one line", () => {
    expect(recordText(bytes('{ "a": 1,\n "b": [1, 2] }'))).toEqual({
      kind: "json",
      text: '{"a":1,"b":[1,2]}',
    });
    expect(recordText(bytes(" [ 1, 2 ] "))).toEqual({ kind: "json", text: "[1,2]" });
  });

  it.each(["42", '"hi"', "true", "null"])("keeps the JSON scalar %j as text", (text) => {
    expect(recordText(bytes(text))).toEqual({ kind: "text", text });
  });

  it("keeps text that is not JSON as is", () => {
    expect(recordText(bytes("{ broken"))).toEqual({ kind: "text", text: "{ broken" });
    expect(recordText(bytes("Xin chào 🇻🇳"))).toEqual({ kind: "text", text: "Xin chào 🇻🇳" });
  });
});

describe("gunzipIfGzip", () => {
  it("decompresses gzip data", async () => {
    const json = '{"logEvents":[{"message":"ERROR boom"}]}';
    expect(new TextDecoder().decode(await gunzipIfGzip(new Uint8Array(gzipSync(json))))).toBe(json);
  });

  it("returns data without the gzip header as is", async () => {
    const plain = bytes('{"a":1}');
    const halfHeader = new Uint8Array([0x1f, 0x00, 0x01]);
    const empty = new Uint8Array();
    expect(await gunzipIfGzip(plain)).toBe(plain);
    expect(await gunzipIfGzip(halfHeader)).toBe(halfHeader);
    expect(await gunzipIfGzip(empty)).toBe(empty);
  });

  it("returns broken gzip data as is", async () => {
    const broken = new Uint8Array([0x1f, 0x8b, 1, 2, 3]);
    expect(await gunzipIfGzip(broken)).toBe(broken);
  });
});

describe("streamNameOfArn", () => {
  it("reads the stream name after the stream marker", () => {
    expect(streamNameOfArn("arn:aws:kinesis:ap-southeast-1:000000000000:stream/clicks")).toBe(
      "clicks",
    );
  });

  it("shows not available for a value without the marker", () => {
    expect(streamNameOfArn("clicks")).toBe(NOT_AVAILABLE);
    expect(streamNameOfArn("")).toBe(NOT_AVAILABLE);
  });
});

describe("streamModeLabel", () => {
  it.each(Object.entries(STREAM_MODES))("labels %s as %s", (mode, label) => {
    expect(streamModeLabel(mode)).toBe(label);
  });

  it("shows not available for an unknown, empty or missing mode", () => {
    expect(streamModeLabel("SOMETHING_NEW")).toBe(NOT_AVAILABLE);
    expect(streamModeLabel("")).toBe(NOT_AVAILABLE);
    expect(streamModeLabel()).toBe(NOT_AVAILABLE);
  });
});

describe("isShardOpen", () => {
  it("is open without an ending sequence number", () => {
    expect(isShardOpen({ SequenceNumberRange: undefined })).toBe(true);
    expect(isShardOpen({ SequenceNumberRange: { StartingSequenceNumber: "0" } })).toBe(true);
    expect(
      isShardOpen({
        SequenceNumberRange: { StartingSequenceNumber: "0", EndingSequenceNumber: "" },
      }),
    ).toBe(true);
  });

  it("is closed with an ending sequence number", () => {
    expect(
      isShardOpen({
        SequenceNumberRange: { StartingSequenceNumber: "0", EndingSequenceNumber: "9" },
      }),
    ).toBe(false);
  });
});

describe("maxRecordBytes", () => {
  it("uses the stream's limit, or 1 MiB when Floci doesn't say", () => {
    expect(maxRecordBytes({ MaxRecordSizeInKiB: 10 })).toBe(10 * 1024);
    expect(maxRecordBytes({})).toBe(DEFAULT_MAX_RECORD_KIB * 1024);
  });
});

describe("defaultShardId", () => {
  it("picks the first shard, like the Data viewer", () => {
    expect(defaultShardId([{ ShardId: "shardId-000000000000" }, { ShardId: "shardId-1" }])).toBe(
      "shardId-000000000000",
    );
    expect(defaultShardId([])).toBeUndefined();
  });
});

describe("readRecords", () => {
  const kinesisReturning = (page: object) => {
    const kinesis = new KinesisClient({ region: "us-east-1" });
    vi.spyOn(kinesis, "send").mockImplementation((async (command: object) =>
      command instanceof GetRecordsCommand ? page : { ShardIterator: "first" }) as never);
    return kinesis;
  };
  const view = { shardId: "shardId-000000000000", position: "LATEST" as const, timestamp: "" };

  it("keeps going after an empty first read, to catch records sent later", async () => {
    const result = await readRecords(
      kinesisReturning({ Records: [], NextShardIterator: "next" }),
      "clicks",
      view,
    );
    expect(result).toMatchObject({ fresh: true, nextIterator: "next", atEnd: false });
  });

  it("ends when reading on gives nothing, though an open shard still returns an iterator", async () => {
    const result = await readRecords(
      kinesisReturning({ Records: [], NextShardIterator: "next" }),
      "clicks",
      "previous",
    );
    expect(result.atEnd).toBe(true);
  });

  it("ends when the shard is closed", async () => {
    const result = await readRecords(
      kinesisReturning({ Records: [{ Data: bytes("a") }] }),
      "clicks",
      "previous",
    );
    expect(result.atEnd).toBe(true);
  });
});
