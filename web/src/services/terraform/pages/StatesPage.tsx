import { useState } from "react";
import Button from "@cloudscape-design/components/button";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import { ActionBar, refreshAction } from "@shared/components";
import {
  emptyOrError,
  EmptyState,
  ListFilter,
  ListHeader,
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
import { formatDate, NOT_AVAILABLE } from "@localconsole/core/shared";
import { NO_STATE_MESSAGE, terraformRoutes, type StateListRow } from "@localconsole/core/terraform";
import { BucketLink } from "../../s3/components/BucketLink.tsx";
import { SetUpBackendModal } from "../components/SetUpBackendModal.tsx";
import { useStates } from "../hooks/useTerraform.ts";
import { TerraformHelp } from "../help.tsx";
import { lockSummary } from "../lockAge.ts";
import { statesCrumbs } from "../routes.ts";

const rowId = (row: StateListRow) => `${row.bucket}/${row.key}`;

export function StatesPage() {
  useBreadcrumbs(statesCrumbs);
  useHelpPanel(TerraformHelp);
  const follow = useFollow();
  const { ref, compact } = useIsCompact();
  const states = useStates();
  const [settingUp, setSettingUp] = useState(false);

  const { items, collectionProps, filterProps, paginationProps, filteredItemsCount } =
    useCollectionParams<StateListRow>(states.data ?? [], {
      filtering: {
        empty: emptyOrError(
          states,
          <EmptyState
            title='No states'
            description={`The console shows Terraform and OpenTofu states stored in an S3 bucket of this Floci (backend "s3"). States on your disk (backend "local") don't show here.`}
            action={<Button onClick={() => setSettingUp(true)}>Set up S3 backend</Button>}
          />,
        ),
      },
    });

  const columns: TableProps.ColumnDefinition<StateListRow>[] = [
    { id: "bucket", header: "Bucket", cell: (row) => <BucketLink name={row.bucket} /> },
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
          <ListHeader
            title='States'
            count={states.data?.length}
            description='Terraform and OpenTofu state files in your S3 buckets, with their locks.'
            actions={<ActionBar compact={compact} actions={[refreshAction(states)]} />}
          />
        }
        filter={
          <ListFilter {...filterProps} label='Find states by key' count={filteredItemsCount} />
        }
        pagination={<Pagination {...paginationProps} />}
      />
      {settingUp && <SetUpBackendModal onDismiss={() => setSettingUp(false)} />}
    </div>
  );
}
