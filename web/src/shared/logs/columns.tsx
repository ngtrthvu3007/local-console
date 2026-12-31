import type { OutputLogEvent } from "@aws-sdk/client-cloudwatch-logs";
import Badge from "@cloudscape-design/components/badge";
import Box from "@cloudscape-design/components/box";
import type { TableProps } from "../components/table/ResponsiveTable.tsx";
import { displayZoneLabel, formatDate, prettyJson } from "@localconsole/core/shared";
import { isErrorLine, logMessageText, trailingJson } from "@localconsole/core/logs";

// Kept apart from LogEvents.tsx so table-only pages (ECS, stream page) don't pull in the filter and time range
const messageStyle = { whiteSpace: "pre-wrap", wordBreak: "break-word" } as const;

export const logEventColumns = (): TableProps.ColumnDefinition<OutputLogEvent>[] => [
  {
    id: "timestamp",
    header: `Timestamp (${displayZoneLabel()})`,
    cell: (event) => formatDate(event.timestamp),
  },
  {
    id: "message",
    header: "Message",
    isRowHeader: true,
    cell: ({ message }) => {
      const trailing = trailingJson(message);

      return (
        <div style={messageStyle}>
          {isErrorLine(message) && (
            <>
              <Badge color='red'>Error</Badge>{" "}
            </>
          )}
          <Box variant='code'>{trailing ? trailing.text : logMessageText(message)}</Box>
          {trailing && (
            <Box variant='code' display='block'>
              {prettyJson(trailing.json)}
            </Box>
          )}
        </div>
      );
    },
  },
];
