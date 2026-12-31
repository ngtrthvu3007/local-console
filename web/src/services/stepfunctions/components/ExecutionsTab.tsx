import { useState } from "react";
import { useCollection } from "@cloudscape-design/collection-hooks";
import type { ExecutionListItem, ExecutionStatus } from "@aws-sdk/client-sfn";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import Select from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { ActionBar, refreshAction, StatusBadge } from "@shared/components";
import {
  emptyOrError,
  EmptyState,
  Table,
  type TableProps,
  TwoLineCell,
} from "@shared/components/table";
import { useFollow, useIsCompact } from "@shared/hooks";
import { formatDate } from "@localconsole/core/shared";
import { ITEM_LIST_WIDTH_PX } from "@shared/constants.ts";
import { usePageSize } from "@shared/settings.ts";
import {
  EXPRESS_NOT_LISTED,
  formatElapsed,
  isListingUnsupported,
  stepfunctionsRoutes,
} from "@localconsole/core/stepfunctions";
import {
  EXECUTION_STATUS_FILTERS,
  STATUS_FILTER_ALL,
  EXECUTION_STATUS_STYLES,
} from "../constants.ts";
import { useExecutionList } from "../hooks/useExecutions.ts";

const STATUS_OPTIONS = [{ value: STATUS_FILTER_ALL, label: "All" }, ...EXECUTION_STATUS_FILTERS];

const elapsedOf = (execution: ExecutionListItem) =>
  execution.startDate && execution.stopDate
    ? formatElapsed(execution.stopDate.getTime() - execution.startDate.getTime())
    : formatElapsed();

export function ExecutionsTab({ machineArn }: { machineArn: string }) {
  const follow = useFollow();
  const { ref, compact } = useIsCompact(ITEM_LIST_WIDTH_PX);
  const [status, setStatus] = useState(STATUS_FILTER_ALL);
  const executions = useExecutionList(
    machineArn,
    status === STATUS_FILTER_ALL ? "" : (status as ExecutionStatus),
  );

  const { items, collectionProps, paginationProps } = useCollection<ExecutionListItem>(
    executions.data ?? [],
    {
      pagination: { pageSize: usePageSize() },
    },
  );

  const nameLink = (execution: ExecutionListItem) => (
    <Link href={stepfunctionsRoutes.execution(execution.executionArn ?? "")} onFollow={follow}>
      {execution.name}
    </Link>
  );
  const wideColumns: TableProps.ColumnDefinition<ExecutionListItem>[] = [
    { id: "name", header: "Name", isRowHeader: true, cell: nameLink },
    {
      id: "status",
      header: "Status",
      cell: (item) => <StatusBadge status={item.status} styles={EXECUTION_STATUS_STYLES} />,
    },
    { id: "started", header: "Started", cell: (item) => formatDate(item.startDate) },
    { id: "duration", header: "Duration", cell: elapsedOf },
  ];
  const compactColumns: TableProps.ColumnDefinition<ExecutionListItem>[] = [
    {
      id: "name",
      header: "Name",
      isRowHeader: true,
      cell: (item) => (
        <TwoLineCell
          primary={
            <SpaceBetween size='xs' direction='horizontal'>
              {nameLink(item)}
              <StatusBadge status={item.status} styles={EXECUTION_STATUS_STYLES} />
            </SpaceBetween>
          }
          secondary={[formatDate(item.startDate), elapsedOf(item)]}
        />
      ),
    },
  ];

  const header = (
    <Header
      counter={executions.data ? `(${executions.data.length})` : undefined}
      actions={<ActionBar compact={compact} actions={[refreshAction(executions)]} />}
    >
      Executions
    </Header>
  );

  const filter = (
    <FormField label='Status'>
      <Select
        selectedOption={STATUS_OPTIONS.find((option) => option.value === status) ?? null}
        options={STATUS_OPTIONS}
        onChange={({ detail }) => setStatus(detail.selectedOption.value ?? STATUS_FILTER_ALL)}
      />
    </FormField>
  );

  return (
    <div ref={ref}>
      <Table
        {...collectionProps}
        variant='container'
        trackBy='executionArn'
        items={items}
        loading={executions.isLoading}
        loadingText='Loading executions'
        columnDefinitions={compact ? compactColumns : wideColumns}
        wrapLines={compact}
        empty={
          isListingUnsupported(executions.error) ? (
            <EmptyState
              title='Executions not listed'
              description={`${EXPRESS_NOT_LISTED} Use Start execution to open a new one.`}
            />
          ) : (
            emptyOrError(
              executions,
              <EmptyState
                title='No executions'
                description={
                  status === STATUS_FILTER_ALL
                    ? "Use Start execution to see how it runs."
                    : "No execution has this status."
                }
              />,
            )
          )
        }
        header={header}
        filter={filter}
        pagination={<Pagination {...paginationProps} />}
      />
    </div>
  );
}
