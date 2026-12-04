import type { OutputLogEvent } from "@aws-sdk/client-cloudwatch-logs";
import Box from "@cloudscape-design/components/box";
import type { TableProps } from "../components/ResponsiveTable.tsx";
import { formatDate, timeZoneLabel } from "@localconsole/core/shared";
import { logMessageText } from "@localconsole/core/logs";

// Kept apart from LogEvents.tsx so table-only pages (ECS, stream page) don't pull in the filter and time range
const messageStyle = { whiteSpace: "pre-wrap", wordBreak: "break-word" } as const;

export const logEventColumns: TableProps.ColumnDefinition<OutputLogEvent>[] = [
  {
    id: "timestamp",
    header: `Timestamp (${timeZoneLabel()})`,
    cell: (event) => formatDate(event.timestamp),
  },
  {
    id: "message",
    header: "Message",
    isRowHeader: true,
    cell: (event) => (
      <div style={messageStyle}>
        <Box variant='code'>{logMessageText(event.message)}</Box>
      </div>
    ),
  },
];
