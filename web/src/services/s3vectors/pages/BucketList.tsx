import { useState } from "react";
import Button from "@cloudscape-design/components/button";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import { ListVectorBucketsCommand, S3VectorsClient } from "@aws-sdk/client-s3vectors";
import { ActionBar, type BarAction, refreshAction } from "@shared/components";
import {
  emptyOrError,
  EmptyState,
  ListFilter,
  ListHeader,
  type OtherRegions,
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
} from "@shared/hooks";
import { countIn } from "@shared/aws.ts";
import { formatDate } from "@localconsole/core/shared";
import { s3vectorsRoutes, type VectorBucketSummary } from "@localconsole/core/s3vectors";
import { DeleteBucketsModal } from "../components/DeleteBucketsModal.tsx";
import { S3VectorsHelp } from "../help.tsx";
import { useVectorBuckets } from "../hooks/useVectorBuckets.ts";
import { s3vectorsBaseCrumbs } from "../routes.ts";

const NAME_FIELD = "vectorBucketName";
const CREATED_FIELD = "creationTime";

const nameOf = ({ vectorBucketName = "" }: VectorBucketSummary) => vectorBucketName;

const bucketsElsewhere: OtherRegions = {
  noun: "vector bucket",
  count: countIn(
    S3VectorsClient,
    async (s3vectors) =>
      (await s3vectors.send(new ListVectorBucketsCommand({}))).vectorBuckets?.length ?? 0,
  ),
};

export function BucketList() {
  useBreadcrumbs(s3vectorsBaseCrumbs);
  useHelpPanel(S3VectorsHelp);
  const follow = useFollow();
  const { ref, compact } = useIsCompact();
  const buckets = useVectorBuckets();
  const [deleting, setDeleting] = useState(false);

  const createButton = (
    <Button href={s3vectorsRoutes.createBucket} onFollow={follow}>
      Create vector bucket
    </Button>
  );

  const { items, collectionProps, filterProps, paginationProps, filteredItemsCount, actions } =
    useCollectionParams<VectorBucketSummary>(buckets.data ?? [], {
      filtering: {
        empty: emptyOrError(
          buckets,
          <EmptyState
            title='No vector buckets'
            otherRegions={bucketsElsewhere}
            action={createButton}
          />,
        ),
      },
      sorting: { defaultState: { sortingColumn: { sortingField: NAME_FIELD } } },
      selection: { trackBy: NAME_FIELD },
    });

  const selected = collectionProps.selectedItems ?? [];
  const finishDelete = () => {
    setDeleting(false);
    actions.setSelectedItems([]);
  };

  const columns: TableProps.ColumnDefinition<VectorBucketSummary>[] = [
    {
      id: "name",
      header: "Name",
      sortingField: NAME_FIELD,
      isRowHeader: true,
      cell: (bucket) => (
        <Link href={s3vectorsRoutes.bucket(nameOf(bucket))} onFollow={follow}>
          {nameOf(bucket)}
        </Link>
      ),
    },
    {
      id: "created",
      header: "Created",
      sortingField: CREATED_FIELD,
      cell: (bucket) => formatDate(bucket.creationTime),
    },
  ];

  const barActions: BarAction[] = [
    refreshAction(buckets),
    { id: "delete", text: "Delete", disabled: !selected.length, onClick: () => setDeleting(true) },
    {
      id: "create",
      text: "Create vector bucket",
      primary: true,
      href: s3vectorsRoutes.createBucket,
    },
  ];

  return (
    <div ref={ref}>
      <Table
        {...collectionProps}
        variant='full-page'
        selectionType='multi'
        ariaLabels={selectionLabels<VectorBucketSummary>("vector bucket", nameOf)}
        trackBy={NAME_FIELD}
        items={items}
        loading={buckets.isLoading}
        loadingText='Loading vector buckets'
        columnDefinitions={columns}
        header={
          <ListHeader
            title='Vector buckets'
            count={buckets.data?.length}
            description='Vector buckets hold indexes of vectors. They are separate from S3 buckets.'
            showRegion
            actions={<ActionBar compact={compact} actions={barActions} />}
          />
        }
        filter={
          <ListFilter
            {...filterProps}
            label='Find vector buckets by name'
            count={filteredItemsCount}
          />
        }
        pagination={<Pagination {...paginationProps} />}
      />
      {deleting && (
        <DeleteBucketsModal
          buckets={selected.map(nameOf)}
          onDismiss={() => setDeleting(false)}
          onDone={finishDelete}
        />
      )}
    </div>
  );
}
