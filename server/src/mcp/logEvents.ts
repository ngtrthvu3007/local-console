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

export const eventRows = (events: FilteredLogEvent[], errorsOnly: boolean) =>
  (errorsOnly ? events.filter((event) => isErrorLine(event.message)) : events).map(eventRow);

const QUOTED_TERM = /"[^"]*"/g;
const TERM_PREFIX = /^[?+-]/;
const NON_WORD = /\W/;
const STRUCTURED_PATTERN = /^\s*[{[]/;
const WHITESPACE = /\s+/;

export const UNQUOTED_TERM_WARNING =
  'Unquoted terms with - or spaces don\'t match as written: use "agt-boom".';

/** A term like agt-boom is split by CloudWatch Logs, so it matches nothing as written. */
export const filterWarning = (filterPattern: string) =>
  !STRUCTURED_PATTERN.test(filterPattern) &&
  filterPattern
    .replace(QUOTED_TERM, " ")
    .split(WHITESPACE)
    .some((term) => NON_WORD.test(term.replace(TERM_PREFIX, "")))
    ? { warning: UNQUOTED_TERM_WARNING }
    : {};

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
