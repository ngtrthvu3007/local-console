import { PinServiceButton } from "@shared/components/PinServiceButton.tsx";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import { ActionBar, refreshAction } from "@shared/components/ActionBar.tsx";
import { ListFilter } from "@shared/components/ListFilter.tsx";
import Table, { type TableProps } from "@shared/components/ResponsiveTable.tsx";
import { EmptyState, emptyOrError } from "@shared/components/TableStates.tsx";
import { useCollectionParams } from "@shared/hooks/useCollectionParams.ts";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useFollow } from "@shared/hooks/useFollow.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { formatDate, NOT_AVAILABLE } from "@localconsole/core/shared";
import {
  NO_STATE_MESSAGE,
  STATE_KEY_SUFFIX,
  terraformRoutes,
  type StateListRow,
} from "@localconsole/core/terraform";
import { useStates } from "../hooks/useTerraform.ts";
import { lockSummary } from "../lockAge.ts";
import { statesCrumbs } from "../routes.ts";

const rowId = (row: StateListRow) => `${row.bucket}/${row.key}`;

export function StatesPage() {
  useBreadcrumbs(statesCrumbs);
  const follow = useFollow();
  const { ref, compact } = useIsCompact();
  const states = useStates();

  const { items, collectionProps, filterProps, paginationProps, filteredItemsCount } =
    useCollectionParams<StateListRow>(states.data ?? [], {
      filtering: {
        empty: emptyOrError(
          states,
          <EmptyState
            title='No Terraform state'
            description={`Terraform and OpenTofu keep their state here when they use the S3 backend. The state key must end with ${STATE_KEY_SUFFIX}.`}
          />,
        ),
      },
    });

  const columns: TableProps.ColumnDefinition<StateListRow>[] = [
    { id: "bucket", header: "Bucket", cell: (row) => row.bucket },
    {
      id: "key",
      header: "Key",
      isRowHeader: true,
      cell: (row) => (
        <Link href={terraformRoutes.state(row.bucket, row.key)} onFollow={follow}>
          {row.key}
        </Link>
      ),
    },
    { id: "workspace", header: "Workspace", cell: (row) => row.workspace },
    {
      id: "modified",
      header: "Last modified",
      cell: (row) => (row.hasState ? formatDate(row.lastModified) : NO_STATE_MESSAGE),
    },
    {
      id: "lock",
      header: "Lock",
      cell: (row) => (row.lock ? lockSummary(row.lock) : (row.lockError ?? NOT_AVAILABLE)),
    },
  ];

  return (
    <div ref={ref}>
      <Table
        {...collectionProps}
        variant='full-page'
        trackBy={rowId}
        items={items}
        loading={states.isLoading}
        loadingText='Loading states'
        columnDefinitions={columns}
        wrapLines={compact}
        header={
          <Header
            variant='awsui-h1-sticky'
            info={<PinServiceButton />}
            counter={states.data ? `(${states.data.length})` : undefined}
            description='Terraform and OpenTofu state files in your S3 buckets, with their locks.'
            actions={<ActionBar compact={compact} actions={[refreshAction(states)]} />}
          >
            States
          </Header>
        }
        filter={
          <ListFilter {...filterProps} label='Find states by key' count={filteredItemsCount} />
        }
        pagination={<Pagination {...paginationProps} />}
      />
    </div>
  );
}
