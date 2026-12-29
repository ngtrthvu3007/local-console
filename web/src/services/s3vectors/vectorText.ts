import { LIST_SEPARATOR, NOT_AVAILABLE, truncate } from "@localconsole/core/shared";
import type { VectorMetadata } from "@localconsole/core/s3vectors";

// A key can be 1,024 characters without a place to break
export const vectorKeyStyle = { overflowWrap: "anywhere" } as const;

const VALUE_PREVIEW_LENGTH = 60;
const DISTANCE_DECIMALS = 4;
const NEEDS_QUOTES = /[\s,]/;

function valuePreview(value: unknown) {
  if (typeof value !== "string") return truncate(JSON.stringify(value), VALUE_PREVIEW_LENGTH);
  const text = truncate(value, VALUE_PREVIEW_LENGTH);
  return NEEDS_QUOTES.test(value) ? `"${text}"` : text;
}

export const metadataSummary = (metadata: VectorMetadata) =>
  Object.entries(metadata ?? {})
    .map(([name, value]) => `${name}: ${valuePreview(value)}`)
    .join(LIST_SEPARATOR) || NOT_AVAILABLE;

// Rounding can leave a tiny negative distance between equal vectors, which would read "-0.0000"
export const distanceText = (distance?: number) =>
  distance === undefined ? NOT_AVAILABLE : Math.max(0, distance).toFixed(DISTANCE_DECIMALS);
