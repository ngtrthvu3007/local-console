import type { ReactNode } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import type { EventSourceMappingConfiguration } from "@aws-sdk/client-lambda";
import { ActionBar, refreshAction, StatusBadge } from "@shared/components";
import {
  emptyOrError,
  Figure,
  FigureHeader,
  Table,
  type TableProps,
} from "@shared/components/table";
import { FUNCTION_TABS } from "@localconsole/core/lambda";
import { TRIGGER_STATE_STYLES } from "../constants.ts";
import { BrokenTriggersAlert } from "./BrokenTriggersAlert.tsx";
import { FunctionLink } from "./FunctionLink.tsx";

type Column = TableProps.ColumnDefinition<EventSourceMappingConfiguration>;

export const TRIGGER_COLUMNS = {
  function: {
    id: "function",
    header: "Function",
    isRowHeader: true,
    cell: ({ FunctionArn = "" }) => <FunctionLink arn={FunctionArn} tab={FUNCTION_TABS.triggers} />,
  },
  state: {
    id: "state",
    header: "State",
    cell: ({ State }) => <StatusBadge status={State} styles={TRIGGER_STATE_STYLES} />,
  },
  batchSize: {
    id: "batch-size",
    header: <FigureHeader>Batch size</FigureHeader>,
    cell: ({ BatchSize }) => <Figure>{BatchSize}</Figure>,
  },
} satisfies Record<string, Column>;

interface Props {
  triggers: UseQueryResult<EventSourceMappingConfiguration[]>;
  columns: Column[];
  compact: boolean;
  description: string;
  empty: ReactNode;
  onAdd: () => void;
}

export function FunctionTriggersTable(props: Props) {
  const { triggers, columns, compact, description, empty, onAdd } = props;
  const mappings = triggers.data ?? [];
  const actions = [refreshAction(triggers), { id: "add", text: "Add trigger", onClick: onAdd }];

  return (
    <SpaceBetween size='l'>
      <BrokenTriggersAlert mappings={mappings} onRemoved={triggers.refetch} />
      <Table
        variant='container'
        items={mappings}
        trackBy='UUID'
        loading={triggers.isLoading}
        loadingText='Loading Lambda triggers'
        columnDefinitions={columns}
        wrapLines
        empty={emptyOrError(triggers, empty)}
        header={
          <Header
            counter={triggers.data ? `(${mappings.length})` : undefined}
            description={description}
            actions={<ActionBar compact={compact} actions={actions} />}
          >
            Lambda triggers
          </Header>
        }
      />
    </SpaceBetween>
  );
}
