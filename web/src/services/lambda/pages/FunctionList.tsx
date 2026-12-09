import { selectionLabels } from "@shared/tableAriaLabels.ts";
import { useState } from "react";
import { useCollectionParams } from "@shared/hooks/useCollectionParams.ts";
import Button from "@cloudscape-design/components/button";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import Table, { type TableProps } from "@shared/components/ResponsiveTable.tsx";
import TextFilter from "@cloudscape-design/components/text-filter";
import type { FunctionConfiguration } from "@aws-sdk/client-lambda";
import { ActionBar, refreshAction, type BarAction } from "@shared/components/ActionBar.tsx";
import { LambdaClient, ListFunctionsCommand } from "@aws-sdk/client-lambda";
import { countIn } from "@shared/aws.ts";
import {
  EmptyState,
  emptyOrError,
  noMatchState,
  type OtherRegions,
} from "@shared/components/TableStates.tsx";
import { formatBytes, formatDate } from "@localconsole/core/shared";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useHelpPanel } from "@shared/hooks/useHelpPanel.ts";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { useFollow } from "@shared/hooks/useFollow.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { DeleteFunctionsModal } from "../components/FunctionModals.tsx";
import { MEGABYTE_UNIT, logGroupOf, lambdaRoutes } from "@localconsole/core/lambda";
import { useFunctions } from "../hooks/useFunctions.ts";
import { lambdaBaseCrumbs } from "../routes.ts";
import { TABLE_PAGE_SIZE } from "@shared/constants.ts";
import { LambdaHelp } from "../help.tsx";

const FUNCTION_NAME_FIELD = "FunctionName";

const functionsElsewhere: OtherRegions = {
  noun: "function",
  count: countIn(
    LambdaClient,
    async (lambda) => (await lambda.send(new ListFunctionsCommand({}))).Functions?.length ?? 0,
  ),
};

export function FunctionList() {
  useBreadcrumbs(lambdaBaseCrumbs);
  useHelpPanel(LambdaHelp);
  const follow = useFollow();
  const { ref, compact } = useIsCompact();
  const { region } = useLoadedConfig();
  const functions = useFunctions();
  const [deleting, setDeleting] = useState(false);

  const createButton = (
    <Button variant='primary' href={lambdaRoutes.createFunction} onFollow={follow}>
      Create function
    </Button>
  );

  const emptyState = emptyOrError(
    functions,
    <EmptyState
      title='No functions'
      otherRegions={functionsElsewhere}
      description={`You don't have any functions in ${region}.`}
      action={createButton}
    />,
  );

  const { items, collectionProps, filterProps, paginationProps, filteredItemsCount, actions } =
    useCollectionParams<FunctionConfiguration>(functions.data ?? [], {
      filtering: {
        empty: emptyState,
        noMatch: noMatchState(() => actions.setFiltering("")),
      },
      sorting: { defaultState: { sortingColumn: { sortingField: FUNCTION_NAME_FIELD } } },
      pagination: { pageSize: TABLE_PAGE_SIZE },
      selection: { trackBy: FUNCTION_NAME_FIELD },
    });

  const selected = collectionProps.selectedItems ?? [];
  const finishDelete = () => {
    setDeleting(false);
    actions.setSelectedItems([]);
  };

  const nameColumn: TableProps.ColumnDefinition<FunctionConfiguration> = {
    id: "name",
    header: "Function name",
    sortingField: FUNCTION_NAME_FIELD,
    isRowHeader: true,
    cell: (item) => (
      <Link href={lambdaRoutes.function(item.FunctionName!)} onFollow={follow}>
        {item.FunctionName}
      </Link>
    ),
  };
  const runtimeColumn: TableProps.ColumnDefinition<FunctionConfiguration> = {
    id: "runtime",
    header: "Runtime",
    sortingField: "Runtime",
    cell: (item) => item.Runtime,
  };
  const otherColumns: TableProps.ColumnDefinition<FunctionConfiguration>[] = [
    {
      id: "code-size",
      header: "Code size",
      sortingField: "CodeSize",
      cell: (item) => formatBytes(item.CodeSize),
    },
    {
      id: "memory",
      header: "Memory",
      sortingField: "MemorySize",
      cell: (item) => `${item.MemorySize} ${MEGABYTE_UNIT}`,
    },
    {
      id: "modified",
      header: "Last modified",
      sortingField: "LastModified",
      cell: (item) => formatDate(item.LastModified),
    },
  ];
  const columns = compact
    ? [nameColumn, runtimeColumn]
    : [nameColumn, runtimeColumn, ...otherColumns];

  const barActions: BarAction[] = [
    refreshAction(functions),
    { id: "delete", text: "Delete", disabled: !selected.length, onClick: () => setDeleting(true) },
    { id: "create", text: "Create function", primary: true, href: lambdaRoutes.createFunction },
  ];

  const header = (
    <Header
      variant='awsui-h1-sticky'
      counter={functions.data ? `(${functions.data.length})` : undefined}
      description={`Functions run your code when they are invoked or triggered. Region: ${region}.`}
      actions={<ActionBar compact={compact} actions={barActions} />}
    >
      Functions
    </Header>
  );

  const filter = (
    <TextFilter
      {...filterProps}
      filteringPlaceholder='Find functions by name'
      filteringAriaLabel='Find functions by name'
      countText={`${filteredItemsCount ?? 0} matches`}
    />
  );

  const functionsToDelete = selected.map((item) => ({
    name: item.FunctionName!,
    arn: item.FunctionArn!,
    logGroup: logGroupOf(item),
  }));

  return (
    <div ref={ref}>
      <Table
        {...collectionProps}
        variant='full-page'
        selectionType='multi'
        ariaLabels={selectionLabels<FunctionConfiguration>(
          "function",
          (item) => item.FunctionName ?? "",
        )}
        trackBy={FUNCTION_NAME_FIELD}
        items={items}
        loading={functions.isLoading}
        loadingText='Loading functions'
        columnDefinitions={columns}
        header={header}
        filter={filter}
        pagination={<Pagination {...paginationProps} />}
      />
      {deleting && (
        <DeleteFunctionsModal
          functions={functionsToDelete}
          onDismiss={() => setDeleting(false)}
          onDone={finishDelete}
        />
      )}
    </div>
  );
}
