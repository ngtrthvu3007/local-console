import { isRecord, prettyJson } from "#shared/utils/json.ts";

export function withParsedBody(response: string): string | undefined {
  try {
    const parsed: unknown = JSON.parse(response);
    if (!isRecord(parsed) || typeof parsed.body !== "string") return undefined;
    return prettyJson({ ...parsed, body: JSON.parse(parsed.body) });
  } catch {
    return undefined;
  }
}
