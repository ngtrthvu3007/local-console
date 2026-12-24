import { useState } from "react";
import Button from "@cloudscape-design/components/button";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import type { TableDescription } from "@aws-sdk/client-dynamodb";
import { DynamoDBClient, ListTablesCommand } from "@aws-sdk/client-dynamodb";
import { ActionBar, type BarAction, refreshAction } from "@shared/components";
import {
  emptyOrError,
  EmptyState,
  Figure,
  FigureHeader,
  ListFilter,
  ListHeader,
  type OtherRegions,
  selectionLabels,
  Table,
  type TableProps,
  TwoLineCell,
} from "@shared/components/table";
import {
  useBreadcrumbs,
  useCollectionParams,
  useFollow,
  useHelpPanel,
  useIsCompact,
} from "@shared/hooks";
import { countIn } from "@shared/aws.ts";
import { pluralize } from "@localconsole/core/shared";
import { DeleteTablesModal } from "../components/DeleteTablesModal.tsx";
import { KeyLabel, keyText } from "../components/KeyLabel.tsx";
import {
  TABLE_STATUS_ACTIVE,
  indexCountOf,
  keySchemaOf,
  dynamodbRoutes,
} from "@localconsole/core/dynamodb";
import { useTables } from "../hooks/useTables.ts";
import { dynamodbBaseCrumbs } from "../routes.ts";
import { DynamoDbHelp } from "../help.tsx";

const TABLE_NAME_FIELD = "TableName";

const itemCountText = (table: TableDescription) => (table.ItemCount ?? 0).toLocaleString();

function TableName({
  table,
  follow,
}: {
  table: TableDescription;
  follow: ReturnType<typeof useFollow>;
}) {
  const link = (
    <Link href={dynamodbRoutes.table(table.TableName!)} onFollow={follow}>
      {table.TableName}
    </Link>
  );
  if (table.TableStatus === TABLE_STATUS_ACTIVE) return link;
  return (
    <SpaceBetween direction='horizontal' size='xs' alignItems='center'>
      {link}
      <StatusIndicator type='in-progress'>{table.TableStatus}</StatusIndicator>
    </SpaceBetween>
  );
}

function compactDetails(table: TableDescription) {
  const keys = keySchemaOf(table);
  const indexCount = indexCountOf(table);
  return [
    keyText(keys.partitionKey),
    keys.sortKey && keyText(keys.sortKey),
    indexCount > 0 && pluralize(indexCount, "index", "indexes"),
  ];
}

const tablesElsewhere: OtherRegions = {
  noun: "table",
  count: countIn(
    DynamoDBClient,
    async (dynamodb) => (await dynamodb.send(new ListTablesCommand({}))).TableNames?.length ?? 0,
  ),
};

export function TableList() {
  useBreadcrumbs(dynamodbBaseCrumbs);
  useHelpPanel(DynamoDbHelp);
  const follow = useFollow();
  const { ref, compact } = useIsCompact();
  const tables = useTables();
  const [deleting, setDeleting] = useState(false);

  const createButton = (
    <Button href={dynamodbRoutes.createTable} onFollow={follow}>
      Create table
    </Button>
  );

  const emptyState = emptyOrError(
    tables,
    <EmptyState title='No tables' otherRegions={tablesElsewhere} action={createButton} />,
  );

  const { items, collectionProps, filterProps, paginationProps, filteredItemsCount, actions } =
    useCollectionParams<TableDescription>(tables.data ?? [], {
      filtering: {
        empty: emptyState,
      },
      sorting: { defaultState: { sortingColumn: { sortingField: TABLE_NAME_FIELD } } },
      selection: { trackBy: TABLE_NAME_FIELD },
    });

  const selected = collectionProps.selectedItems ?? [];
  const finishDelete = () => {
    setDeleting(false);
    actions.setSelectedItems([]);
  };

  const nameColumn: TableProps.ColumnDefinition<TableDescription> = {
    id: "name",
    header: "Name",
    sortingField: TABLE_NAME_FIELD,
    isRowHeader: true,
    cell: (table) => <TableName table={table} follow={follow} />,
  };
  const itemsColumn: TableProps.ColumnDefinition<TableDescription> = {
    id: "items",
    header: <FigureHeader>Items</FigureHeader>,
    sortingField: "ItemCount",
    cell: (table) => <Figure>{itemCountText(table)}</Figure>,
  };
  const wideColumns: TableProps.ColumnDefinition<TableDescription>[] = [
    nameColumn,
    {
      id: "partition-key",
      header: "Partition key",
      cell: (table) => <KeyLabel attribute={keySchemaOf(table).partitionKey} />,
    },
    {
      id: "sort-key",
      header: "Sort key",
      cell: (table) => <KeyLabel attribute={keySchemaOf(table).sortKey} />,
    },
    {
      id: "indexes",
      header: <FigureHeader>Indexes</FigureHeader>,
      cell: (table) => <Figure>{indexCountOf(table)}</Figure>,
    },
    itemsColumn,
  ];
  const compactColumns: TableProps.ColumnDefinition<TableDescription>[] = [
    {
      ...nameColumn,
      cell: (table) => (
        <TwoLineCell
          primary={<TableName table={table} follow={follow} />}
          secondary={compactDetails(table)}
        />
      ),
    },
    itemsColumn,
  ];

  const barActions: BarAction[] = [
    refreshAction(tables),
    { id: "delete", text: "Delete", disabled: !selected.length, onClick: () => setDeleting(true) },
    { id: "create", text: "Create table", primary: true, href: dynamodbRoutes.createTable },
  ];

  const header = (
    <ListHeader
      title='Tables'
      count={tables.data?.length}
      description='Tables hold your items.'
      showRegion
      actions={<ActionBar compact={compact} actions={barActions} />}
    />
  );

  const filter = (
    <ListFilter {...filterProps} label='Find tables by name' count={filteredItemsCount} />
  );

  return (
    <div ref={ref}>
      <Table
        {...collectionProps}
        variant='full-page'
        selectionType='multi'
        ariaLabels={selectionLabels<TableDescription>("table", (item) => item.TableName ?? "")}
        trackBy={TABLE_NAME_FIELD}
        items={items}
        loading={tables.isLoading}
        loadingText='Loading tables'
        columnDefinitions={compact ? compactColumns : wideColumns}
        wrapLines={compact}
        header={header}
        filter={filter}
        pagination={<Pagination {...paginationProps} />}
      />
      {deleting && (
        <DeleteTablesModal
          tables={selected}
          onDismiss={() => setDeleting(false)}
          onDone={finishDelete}
        />
      )}
    </div>
  );
}
