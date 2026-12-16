import type { CallToolResult } from "@modelcontextprotocol/server";
import { z } from "zod";
import { errorMessage, FLOCI_START_COMMAND } from "@localconsole/core/shared";
import { HEALTH_TIMEOUT_MS } from "../constants.ts";
import { MCP_MAX_TEXT_CHARS, MCP_PAGE_SIZE } from "./constants.ts";

export const FLOCI_DOWN_MESSAGE = `Floci isn't running. Start it from the folder with the console's docker-compose.yml: ${FLOCI_START_COMMAND}`;

export const FLOCI_TIMEOUT_MESSAGE = `Floci didn't answer within ${HEALTH_TIMEOUT_MS} ms. It may be busy or stuck: check its logs.`;
const TIMEOUT_ERROR = "TimeoutError";

const UNREACHABLE_CODES = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN"]);

interface NetworkError {
  code?: string;
  cause?: NetworkError;
  errors?: NetworkError[];
}

// The Node SDK puts the code on the error, fetch on its cause; localhost (IPv4 + IPv6) wraps them in an AggregateError
const isUnreachable = (error?: NetworkError): boolean =>
  Boolean(error) &&
  (UNREACHABLE_CODES.has(error?.code ?? "") ||
    isUnreachable(error?.cause) ||
    (error?.errors ?? []).some(isUnreachable));

const textResult = (text: string, isError = false): CallToolResult => ({
  content: [{ type: "text", text }],
  ...(isError && { isError }),
});

// Text is JSON for clients that don't read structuredContent; the JSON round-trip turns Dates into the same strings on both sides
export function ok(data: object, consoleUrl?: string): CallToolResult {
  const text = JSON.stringify({ ...data, ...(consoleUrl && { consoleUrl }) });

  return { content: [{ type: "text", text }], structuredContent: JSON.parse(text) };
}

export function fail(error: unknown): CallToolResult {
  if (error instanceof z.ZodError) return textResult(z.prettifyError(error), true);
  if ((error as Error)?.name === TIMEOUT_ERROR) return textResult(FLOCI_TIMEOUT_MESSAGE, true);

  return textResult(
    isUnreachable(error as NetworkError) ? FLOCI_DOWN_MESSAGE : errorMessage(error),
    true,
  );
}

// Core bulk operations (runEach) don't throw; they return failures
export function bulkResult(
  result: { count: number; failures: string[] },
  consoleUrl: string,
  extra: object = {},
): CallToolResult {
  const body = ok(
    {
      count: result.count,
      ...(result.failures.length && { failures: result.failures }),
      ...extra,
    },
    consoleUrl,
  );

  return result.failures.length ? { ...body, isError: true } : body;
}

export const tooLargeForMcp = (what: string, consoleUrl: string) =>
  new Error(`${what} is too large for MCP, use the console: ${consoleUrl}`);

export function truncateText(text: string, max = MCP_MAX_TEXT_CHARS) {
  return text.length > max
    ? { text: text.slice(0, max), truncated: true }
    : { text, truncated: false };
}

/** Data may be plain text (SQS and SNS input, an error page): only a JSON object or array becomes data. */
export function jsonOrText(text?: string) {
  if (!text) return undefined;

  try {
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === "object" && parsed !== null ? parsed : text;
  } catch {
    return text;
  }
}

// nextToken is an offset: core reads the whole list (local data is small), MCP only pages to keep agent context small
export function page<T>(items: readonly T[], limit = MCP_PAGE_SIZE, nextToken?: string) {
  const start = Number(nextToken ?? 0);
  const end = start + limit;

  return { items: items.slice(start, end), ...(end < items.length && { nextToken: String(end) }) };
}
