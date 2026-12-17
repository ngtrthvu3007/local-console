import type { FilteredLogEvent } from "@aws-sdk/client-cloudwatch-logs";
import { z } from "zod";
import { isErrorLine, LOG_RANGES } from "@localconsole/core/logs";
import { epochMsToIso } from "./input.ts";
import { truncateText } from "./result.ts";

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
