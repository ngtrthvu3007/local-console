import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { NOT_AVAILABLE } from "#shared/constants.ts";
import { STREAM_MODES } from "#services/kinesis/constants.ts";
import {
  gunzipIfGzip,
  isShardOpen,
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
