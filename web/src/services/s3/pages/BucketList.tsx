import { useState } from "react";
import Button from "@cloudscape-design/components/button";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import type { Bucket } from "@aws-sdk/client-s3";
import {
  ActionBar,
  type BarAction,
  copyAction,
  refreshAction,
  RegionName,
} from "@shared/components";
import {
  emptyOrError,
  EmptyState,
  ListFilter,
  ListHeader,
  selectionLabels,
  Table,
  type TableProps,
} from "@shared/components/table";
import {
  useBreadcrumbs,
  useCollectionParams,
  useFollow,
  useHelpPanel,
  useIsCompact,
  useLoadedConfig,
} from "@shared/hooks";
import { formatDate } from "@localconsole/core/shared";
import { DeleteBucketModal, EmptyBucketModal } from "../components/BucketModals.tsx";
import { useBuckets } from "../hooks/useBuckets.ts";
import { s3Routes } from "@localconsole/core/s3";
import { s3BaseCrumbs } from "../routes.ts";
import { S3Help } from "../help.tsx";

const BUCKET_NAME_FIELD = "Name";
const CREATION_DATE_FIELD = "CreationDate";

export function BucketList() {
  useBreadcrumbs(s3BaseCrumbs);
  useHelpPanel(S3Help);
  const follow = useFollow();
  const { ref, compact } = useIsCompact();
  const { region } = useLoadedConfig();
  const buckets = useBuckets();
  const [openModal, setOpenModal] = useState<"delete" | "empty" | null>(null);

  const createButton = (
    <Button href={s3Routes.createBucket} onFollow={follow}>
      Create bucket
    </Button>
  );

  const emptyState = emptyOrError(
    buckets,
    <EmptyState
      title='No buckets'
      description={
        <>
          You don't have any buckets in <RegionName region={region} />.
        </>
      }
      action={createButton}
    />,
  );

  const { items, collectionProps, filterProps, paginationProps, filteredItemsCount, actions } =
    useCollectionParams<Bucket>(buckets.data ?? [], {
      filtering: {
        empty: emptyState,
      },
      sorting: { defaultState: { sortingColumn: { sortingField: BUCKET_NAME_FIELD } } },
      selection: { trackBy: BUCKET_NAME_FIELD },
    });

  const selectedBucket = collectionProps.selectedItems?.[0]?.Name;
  const closeModal = () => setOpenModal(null);
  const finishDelete = () => {
    closeModal();
    actions.setSelectedItems([]);
  };

  const nameColumn: TableProps.ColumnDefinition<Bucket> = {
    id: "name",
    header: "Name",
    sortingField: BUCKET_NAME_FIELD,
    isRowHeader: true,
    cell: (bucket) => (
      <Link href={s3Routes.bucket(bucket.Name!)} onFollow={follow}>
        {bucket.Name}
      </Link>
    ),
  };
  const createdColumn: TableProps.ColumnDefinition<Bucket> = {
    id: "created",
    header: "Creation date",
    sortingField: CREATION_DATE_FIELD,
    cell: (bucket) => formatDate(bucket.CreationDate),
  };
  const columns = compact ? [nameColumn] : [nameColumn, createdColumn];

  const barActions: BarAction[] = [
    refreshAction(buckets),
    copyAction("Copy name", selectedBucket, "bucket name"),
    { id: "empty", text: "Empty", disabled: !selectedBucket, onClick: () => setOpenModal("empty") },
    {
      id: "delete",
      text: "Delete",
      disabled: !selectedBucket,
      onClick: () => setOpenModal("delete"),
    },
    { id: "create", text: "Create bucket", primary: true, href: s3Routes.createBucket },
  ];

  const header = (
    <ListHeader
      title='Buckets'
      count={buckets.data?.length}
      description='Buckets are containers for data stored in S3.'
      showRegion
      actions={<ActionBar compact={compact} actions={barActions} />}
    />
  );

  const filter = (
    <ListFilter {...filterProps} label='Find buckets by name' count={filteredItemsCount} />
  );

  return (
    <div ref={ref}>
      <Table
        {...collectionProps}
        variant='full-page'
        selectionType='single'
        ariaLabels={selectionLabels<Bucket>("bucket", (item) => item.Name ?? "")}
        trackBy={BUCKET_NAME_FIELD}
        items={items}
        loading={buckets.isLoading}
        loadingText='Loading buckets'
        columnDefinitions={columns}
        header={header}
        filter={filter}
        pagination={<Pagination {...paginationProps} />}
      />
      {selectedBucket && (
        <>
          <DeleteBucketModal
            bucket={selectedBucket}
            visible={openModal === "delete"}
            onDismiss={closeModal}
            onDone={finishDelete}
          />
          <EmptyBucketModal
            bucket={selectedBucket}
            visible={openModal === "empty"}
            onDismiss={closeModal}
          />
        </>
      )}
    </div>
  );
}
