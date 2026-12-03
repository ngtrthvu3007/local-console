import { FLOCI_ACCOUNT_ID } from "#shared/constants.ts";
import { jsonObjectError } from "#shared/utils/json.ts";

// Floci accepts non-JSON patterns, so validate here
export function patternError(text: string): string | undefined {
  return text.trim()
    ? jsonObjectError(text, "An event pattern is a JSON object.")
    : "Enter an event pattern.";
}

const S3_SOURCE = JSON.stringify("aws.s3");

// Match the quoted JSON string so a bucket name doesn't match a substring; operators (prefix…) aren't handled
export function matchesS3Bucket(eventPattern: string | undefined, bucket: string): boolean {
  const pattern = eventPattern ?? "";

  return (
    pattern.includes(S3_SOURCE) &&
    (!pattern.includes('"bucket"') || pattern.includes(JSON.stringify(bucket)))
  );
}

// TestEventPattern needs a full event envelope; devs only write source, detail-type, detail
export function wrapSampleEvent(text: string, region: string): string {
  const sample = JSON.parse(text) as Record<string, unknown>;

  return JSON.stringify({
    id: crypto.randomUUID(),
    account: FLOCI_ACCOUNT_ID,
    time: new Date().toISOString(),
    region,
    resources: [],
    ...sample,
  });
}
