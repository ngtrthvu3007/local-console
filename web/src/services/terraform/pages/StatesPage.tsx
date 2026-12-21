import { PinServiceButton } from "@shared/components/PinServiceButton.tsx";
import Header from "@cloudscape-design/components/header";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import SpaceBetween from "@cloudscape-design/components/space-between";
import shHighlight from "@cloudscape-design/code-view/highlight/sh";
import { CodeSnippet } from "@shared/components/CodeSnippet.tsx";
import { hclHighlight } from "@shared/codeHighlight.ts";
import { TERRAFORM_DOCS_URL } from "@shared/constants.ts";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { s3Routes } from "@localconsole/core/s3";
import { ActionBar, refreshAction } from "@shared/components/ActionBar.tsx";
import { ListFilter } from "@shared/components/ListFilter.tsx";
import Table, { type TableProps } from "@shared/components/ResponsiveTable.tsx";
import { EmptyState, emptyOrError } from "@shared/components/TableStates.tsx";
import { useCollectionParams } from "@shared/hooks/useCollectionParams.ts";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useHelpPanel } from "@shared/hooks/useHelpPanel.ts";
import { useFollow } from "@shared/hooks/useFollow.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { formatDate, NOT_AVAILABLE } from "@localconsole/core/shared";
import {
  NO_STATE_MESSAGE,
  TERRAFORM_STATE_BUCKET,
  terraformRoutes,
  type StateListRow,
} from "@localconsole/core/terraform";
import { useStates } from "../hooks/useTerraform.ts";
import { backendBlock, TERRAFORM_INIT, terraformRun } from "../backendSnippet.ts";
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
  const { region, flociPublicUrl } = useLoadedConfig();

  const { items, collectionProps, filterProps, paginationProps, filteredItemsCount } =
    useCollectionParams<StateListRow>(states.data ?? [], {
      filtering: {
        empty: emptyOrError(
          states,
          <EmptyState
            title='No states found in this Floci'
            description={`The console shows Terraform and OpenTofu states stored in an S3 bucket of this Floci (backend "s3"). States on your disk (backend "local") don't show here.`}
            action={
              <SpaceBetween size='xs'>
                <Box textAlign='left'>
                  <SpaceBetween size='xs'>
                    <CodeSnippet code={backendBlock(region)} highlight={hclHighlight} />
                    <CodeSnippet
                      code={terraformRun(flociPublicUrl, TERRAFORM_INIT)}
                      highlight={shHighlight}
                    />
                  </SpaceBetween>
                </Box>
                <SpaceBetween size='xs' direction='horizontal'>
                  <Button
                    href={s3Routes.createBucketNamed(TERRAFORM_STATE_BUCKET)}
                    onFollow={follow}
                  >
                    Create bucket
                  </Button>
                  <Link external href={TERRAFORM_DOCS_URL}>
                    Learn more
                  </Link>
                </SpaceBetween>
              </SpaceBetween>
            }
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
