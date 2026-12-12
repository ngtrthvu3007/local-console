import type { Shard, StreamDescriptionSummary } from "@aws-sdk/client-kinesis";
import { KIBIBYTE, NOT_AVAILABLE } from "#shared/constants.ts";
import { DEFAULT_MAX_RECORD_KIB, STREAM_MODES } from "./constants.ts";

interface RecordText {
  kind: "json" | "text" | "binary";
  text: string;
}

// fatal: invalid UTF-8 throws instead of turning into �, so binary data is detected
const utf8Decoder = new TextDecoder("utf-8", { fatal: true });

export function recordText(data: Uint8Array | undefined): RecordText {
  if (!data) return { kind: "text", text: "" };
  let text: string;
  try {
    text = utf8Decoder.decode(data);
  } catch {
    return { kind: "binary", text: `Binary (${data.length} bytes)` };
  }

  // Only objects / arrays count as JSON: "42" or "\"hi\"" stay as text
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed === "object" && parsed !== null)
      return { kind: "json", text: JSON.stringify(parsed) };
  } catch {
    // Not JSON: shown as text
  }
  return { kind: "text", text };
}

// CloudWatch Logs subscription filters send gzipped JSON; anything else, or broken gzip, is returned as is
const GZIP_MAGIC = [0x1f, 0x8b];
export async function gunzipIfGzip(data: Uint8Array): Promise<Uint8Array> {
  if (!GZIP_MAGIC.every((byte, index) => data[index] === byte)) return data;
  try {
    const stream = new Blob([data.slice()]).stream().pipeThrough(new DecompressionStream("gzip"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    return data;
  }
}

// "arn:aws:kinesis:…:stream/clicks" → "clicks"
const STREAM_ARN_MARKER = ":stream/";
export const streamNameOfArn = (arn: string) => arn.split(STREAM_ARN_MARKER)[1] ?? NOT_AVAILABLE;

const isStreamMode = (mode: string): mode is keyof typeof STREAM_MODES => mode in STREAM_MODES;
export const streamModeLabel = (mode?: string) =>
  mode && isStreamMode(mode) ? STREAM_MODES[mode] : NOT_AVAILABLE;

export const isShardOpen = (shard: Pick<Shard, "SequenceNumberRange">) =>
  !shard.SequenceNumberRange?.EndingSequenceNumber;

export const maxRecordBytes = (stream: Pick<StreamDescriptionSummary, "MaxRecordSizeInKiB">) =>
  (stream.MaxRecordSizeInKiB ?? DEFAULT_MAX_RECORD_KIB) * KIBIBYTE;

export const defaultShardId = (shards: readonly Pick<Shard, "ShardId">[]) => shards[0]?.ShardId;
