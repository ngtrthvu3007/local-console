import { useState } from "react";
import Button from "@cloudscape-design/components/button";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import { ActionBar, type BarAction, refreshAction } from "@shared/components";
import {
  emptyOrError,
  EmptyState,
  ListFilter,
  selectionLabels,
  Table,
  type TableProps,
} from "@shared/components/table";
import { useCollectionParams, useFollow } from "@shared/hooks";
import { formatDate } from "@localconsole/core/shared";
import { type IndexSummary, s3vectorsRoutes } from "@localconsole/core/s3vectors";
import { useIndexes } from "../hooks/useIndexes.ts";
import { DeleteIndexesModal } from "./DeleteIndexesModal.tsx";

const NAME_FIELD = "indexName";
const CREATED_FIELD = "creationTime";

const nameOf = ({ indexName = "" }: IndexSummary) => indexName;

export function IndexesTable({ bucket, compact }: { bucket: string; compact: boolean }) {
  const follow = useFollow();
  const indexes = useIndexes(bucket);
  const [deleting, setDeleting] = useState(false);

  const { items, collectionProps, filterProps, paginationProps, filteredItemsCount, actions } =
    useCollectionParams<IndexSummary>(indexes.data ?? [], {
      filtering: {
        empty: emptyOrError(
          indexes,
          <EmptyState
            title='No indexes'
            description='Your app writes vectors to an index.'
            action={
              <Button href={s3vectorsRoutes.createIndex(bucket)} onFollow={follow}>
                Create index
              </Button>
            }
          />,
        ),
      },
      sorting: { defaultState: { sortingColumn: { sortingField: NAME_FIELD } } },
      selection: { trackBy: NAME_FIELD },
    });

  const selected = collectionProps.selectedItems ?? [];

  const columns: TableProps.ColumnDefinition<IndexSummary>[] = [
    {
      id: "name",
      header: "Name",
      sortingField: NAME_FIELD,
      isRowHeader: true,
      cell: (index) => (
        <Link href={s3vectorsRoutes.index(bucket, nameOf(index))} onFollow={follow}>
          {nameOf(index)}
        </Link>
      ),
    },
    {
      id: "created",
      header: "Created",
      sortingField: CREATED_FIELD,
      cell: (index) => formatDate(index.creationTime),
    },
  ];

  const barActions: BarAction[] = [
    refreshAction(indexes),
    { id: "delete", text: "Delete", disabled: !selected.length, onClick: () => setDeleting(true) },
    {
      id: "create",
      text: "Create index",
      primary: true,
      href: s3vectorsRoutes.createIndex(bucket),
    },
  ];

  return (
    <>
      <Table
        {...collectionProps}
        selectionType='multi'
        ariaLabels={{
          ...selectionLabels<IndexSummary>("index", nameOf),
          allItemsSelectionLabel: () => "Select all indexes",
        }}
        trackBy={NAME_FIELD}
        items={items}
        loading={indexes.isLoading}
        loadingText='Loading indexes'
        columnDefinitions={columns}
        header={
          <Header
            variant='h2'
            counter={indexes.data ? `(${indexes.data.length})` : undefined}
            actions={<ActionBar compact={compact} actions={barActions} />}
          >
            Indexes
          </Header>
        }
        filter={
          <ListFilter {...filterProps} label='Find indexes by name' count={filteredItemsCount} />
        }
        pagination={<Pagination {...paginationProps} />}
      />
      {deleting && (
        <DeleteIndexesModal
          bucket={bucket}
          indexes={selected.map(nameOf)}
          onDismiss={() => setDeleting(false)}
          onDone={() => {
            setDeleting(false);
            actions.setSelectedItems([]);
          }}
        />
      )}
    </>
  );
}
