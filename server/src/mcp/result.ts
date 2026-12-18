import type { CallToolResult } from "@modelcontextprotocol/server";
import { z } from "zod";
import { errorMessage, FLOCI_START_COMMAND, runEach } from "@localconsole/core/shared";
import { HEALTH_TIMEOUT_MS } from "../constants.ts";
import { MCP_MAX_TEXT_CHARS, MCP_PAGE_SIZE } from "./constants.ts";
import { agentText } from "./wording.ts";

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

/** Same form as the SDK's own input errors, so every validation error reads alike. */
const validationMessage = ({ issues }: z.ZodError) =>
  issues
    .map(({ path, message }) => (path.length ? `${path.join(".")}: ${message}` : message))
    .join(", ");

export function fail(error: unknown): CallToolResult {
  if (error instanceof z.ZodError) return textResult(validationMessage(error), true);
  if ((error as Error)?.name === TIMEOUT_ERROR) return textResult(FLOCI_TIMEOUT_MESSAGE, true);

  return textResult(
    isUnreachable(error as NetworkError) ? FLOCI_DOWN_MESSAGE : agentText(errorMessage(error)),
    true,
  );
}

const TRAILING_PERIOD = /\.$/;

/** Adds the way out to the error AWS names; the name stays in the text. Other errors pass through. */
export function withHint(error: unknown, name: string, hint: string): never {
  if (!(error instanceof Error) || error.name !== name) throw error;
  throw new Error(`${errorMessage(error).replace(TRAILING_PERIOD, "")}. ${hint}`, {
    cause: error,
  });
}

interface BulkOutcome {
  count: number;
  failures: string[];
}

// Core bulk operations (runEach) don't throw; they return failures
export function bulkResult(
  result: BulkOutcome,
  consoleUrl: string,
  extra: object = {},
): CallToolResult {
  const body = ok(
    {
      count: result.count,
      ...(result.failures.length && { failures: result.failures }),
      ...(result.failures.length && result.count && { note: "The others are done." }),
      ...extra,
    },
    consoleUrl,
  );

  return result.failures.length ? { ...body, isError: true } : body;
}

/** One wrong name must not stop the rest: resolve each, then act on found and report failures. */
export async function resolveEach<T>(
  refs: readonly string[],
  resolve: (ref: string) => Promise<T>,
) {
  const found: T[] = [];
  const { failures } = await runEach(refs, String, async (ref) => found.push(await resolve(ref)));
  return { found, failures };
}

export async function actOnFound<T>(
  refs: readonly string[],
  resolve: (ref: string) => Promise<T>,
  act: (found: T[]) => Promise<BulkOutcome>,
): Promise<BulkOutcome> {
  const { found, failures } = await resolveEach(refs, resolve);
  const outcome = await act(found);
  return { count: outcome.count, failures: [...failures, ...outcome.failures] };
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
