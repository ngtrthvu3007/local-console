import type { FilteredLogEvent } from "@aws-sdk/client-cloudwatch-logs";
import { z } from "zod";
import { isErrorLine, LOG_RANGES } from "@localconsole/core/logs";
import { epochMsToIso } from "./input.ts";
import { page, truncateText } from "./result.ts";

export const logFilterFields = {
  rangeId: z.enum(LOG_RANGES.map((range) => range.id)).describe("Time range of logs."),
  filterPattern: z
    .string()
    .describe(
      'CloudWatch Logs filter pattern, e.g. ERROR. Quote terms with - or spaces: "order-42".',
    ),
  errorsOnly: z.boolean().describe("Keep only error lines."),
};

export const eventRow = ({
  timestamp,
  logStreamName,
  message = "",
}: Pick<FilteredLogEvent, "timestamp" | "logStreamName" | "message">) => {
  const { text, truncated } = truncateText(message);

  return {
    timestamp: epochMsToIso(timestamp),
    logStreamName,
    message: text,
    ...(truncated && { truncated }),
  };
};

const eventRows = (events: FilteredLogEvent[], errorsOnly: boolean) =>
  (errorsOnly ? events.filter((event) => isErrorLine(event.message)) : events).map(eventRow);

const QUOTED_TERM = /"[^"]*"/g;
const TERM_PREFIX = /^[?+-]/;
const NON_WORD = /\W/;
const STRUCTURED_PATTERN = /^\s*[{[]/;
const WHITESPACE = /\s+/;

const quoteHint = (term: string) =>
  `Unquoted terms with - or spaces don't match as written: use ${term}.`;

// A term like order-42 is split by CloudWatch Logs, so it matches nothing as written
function filterWarning(filterPattern: string) {
  if (STRUCTURED_PATTERN.test(filterPattern)) return {};
  const term = filterPattern
    .replace(QUOTED_TERM, " ")
    .split(WHITESPACE)
    .find((candidate) => NON_WORD.test(candidate.replace(TERM_PREFIX, "")));
  if (!term) return {};
  const prefix = term.match(TERM_PREFIX)?.[0] ?? "";
  return { warning: quoteHint(`${prefix}"${term.slice(prefix.length)}"`) };
}

interface EventPageOptions {
  errorsOnly: boolean;
  filterPattern: string;
  limit?: number;
  nextToken?: string;
}

export const eventPage = (
  events: FilteredLogEvent[],
  { errorsOnly, filterPattern, limit, nextToken }: EventPageOptions,
) => ({
  ...page(eventRows(events, errorsOnly), limit, nextToken),
  ...filterWarning(filterPattern),
});
