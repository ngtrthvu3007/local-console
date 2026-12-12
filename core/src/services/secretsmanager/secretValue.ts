import { z } from "zod";
import type { KeyValue } from "#shared/types/keyValue.ts";
import { prettyJson } from "#shared/utils/json.ts";
import type { CreateSecretForm } from "./schemas.ts";

export type { KeyValue };

// Only flat all-string objects get the table editor: other types would change type on save
const flatStringObject = z.record(z.string(), z.string());

export function keyValueOf(text: string): KeyValue[] | undefined {
  let parsed: unknown;

  try {
    parsed = JSON.parse(text);
  } catch {
    return undefined;
  }

  const result = flatStringObject.safeParse(parsed);

  return result.success
    ? Object.entries(result.data).map(([key, value]) => ({ key, value }))
    : undefined;
}

export const textOfKeyValue = (entries: readonly KeyValue[]) =>
  JSON.stringify(Object.fromEntries(entries.map(({ key, value }) => [key, value])));

export const secretValueOf = ({
  type,
  entries,
  plaintext,
}: Pick<CreateSecretForm, "type" | "entries" | "plaintext">) =>
  type === "keyValue" ? textOfKeyValue(entries) : plaintext;

// Pretty-print one-line JSON (e.g. RDS rds!… secrets) only if it round-trips to the exact original:
// huge numbers, duplicate keys… would change value, and Copy copies the shown text
export function readableText(text: string): string {
  try {
    const parsed: unknown = JSON.parse(text);
    return JSON.stringify(parsed) === text ? prettyJson(parsed) : text;
  } catch {
    return text;
  }
}
