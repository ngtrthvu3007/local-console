import type { ParameterHistory } from "@aws-sdk/client-ssm";
import Header from "@cloudscape-design/components/header";
import { ActionBar, refreshAction } from "@shared/components/ActionBar.tsx";
import { Figure, FigureHeader } from "@shared/components/Figure.tsx";
import Table, { TwoLineCell, type TableProps } from "@shared/components/ResponsiveTable.tsx";
import { EmptyState, emptyOrError } from "@shared/components/TableStates.tsx";
import { NOT_AVAILABLE, formatDate } from "@localconsole/core/shared";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { useParameterHistory } from "../hooks/useParameters.ts";
import { ParameterValue } from "./ParameterValue.tsx";

const VERSION_LABEL = "Version";

const valueOf = (entry: ParameterHistory) => (
  <ParameterValue type={entry.Type} value={entry.Value ?? ""} />
);

const versionColumn: TableProps.ColumnDefinition<ParameterHistory> = {
  id: "version",
  header: <FigureHeader>{VERSION_LABEL}</FigureHeader>,
  isRowHeader: true,
  cell: (entry) => <Figure>{entry.Version}</Figure>,
};

const WIDE_COLUMNS: TableProps.ColumnDefinition<ParameterHistory>[] = [
  versionColumn,
  { id: "value", header: "Value", cell: valueOf },
  { id: "type", header: "Type", cell: (entry) => entry.Type },
  { id: "modified", header: "Last modified", cell: (entry) => formatDate(entry.LastModifiedDate) },
  { id: "description", header: "Description", cell: (entry) => entry.Description || NOT_AVAILABLE },
];

const COMPACT_COLUMNS: TableProps.ColumnDefinition<ParameterHistory>[] = [
  {
    id: "value",
    header: "Value",
    isRowHeader: true,
    cell: (entry) => (
      <TwoLineCell
        primary={valueOf(entry)}
        secondary={[
          `${VERSION_LABEL} ${entry.Version}`,
          entry.Type,
          formatDate(entry.LastModifiedDate),
        ]}
      />
    ),
  },
];

export function HistoryTab({ name }: { name: string }) {
  const { ref, compact } = useIsCompact();
  const history = useParameterHistory(name);
  const rows = history.data ?? [];

  return (
    <div ref={ref}>
      <Table
        variant='container'
        trackBy='Version'
        items={rows}
        loading={history.isLoading}
        loadingText='Loading history'
        columnDefinitions={compact ? COMPACT_COLUMNS : WIDE_COLUMNS}
        wrapLines={compact}
        empty={emptyOrError(history, <EmptyState title='No versions' />)}
        header={
          <Header
            counter={history.data ? `(${rows.length})` : undefined}
            description='Every value this parameter has had. Each save adds a version.'
            actions={<ActionBar compact={compact} actions={[refreshAction(history)]} />}
          >
            History
          </Header>
        }
      />
    </div>
  );
}
