import { useState } from "react";
import type { Stack } from "@aws-sdk/client-cloudformation";
import Button from "@cloudscape-design/components/button";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import { CloudFormationClient } from "@aws-sdk/client-cloudformation";
import { ActionBar, type BarAction, refreshAction, RegionName } from "@shared/components";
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
  useLoadedConfig,
} from "@shared/hooks";
import { createCloudFormationService } from "@localconsole/core/cloudformation";
import { countIn } from "@shared/aws.ts";
import { formatDate } from "@localconsole/core/shared";
import { DeleteStackModal } from "../components/DeleteStackModal.tsx";
import { CloudFormationHelp } from "../help.tsx";
import { StackStatus } from "../components/StackStatus.tsx";
import { useStacks } from "../hooks/useStacks.ts";
import { cloudformationRoutes } from "@localconsole/core/cloudformation";
import { stacksCrumbs } from "../routes.ts";

const NAME_FIELD = "StackName";

const stacksElsewhere: OtherRegions = {
  noun: "stack",
  count: countIn(
    CloudFormationClient,
    async (cloudformation) =>
      (await createCloudFormationService(cloudformation).listStacks()).length,
  ),
};

export function StackList() {
  useBreadcrumbs(stacksCrumbs);
  useHelpPanel(CloudFormationHelp);
  const follow = useFollow();
  const { ref, compact } = useIsCompact();
  const { region } = useLoadedConfig();
  const stacks = useStacks();
  const [deleting, setDeleting] = useState(false);

  const { items, collectionProps, filterProps, paginationProps, filteredItemsCount, actions } =
    useCollectionParams<Stack>(stacks.data ?? [], {
      filtering: {
        empty: emptyOrError(
          stacks,
          <EmptyState
            title='No stacks'
            otherRegions={stacksElsewhere}
            description={
              <>
                You don't have any stacks in <RegionName region={region} />. Deploy one with CDK or
                the AWS CLI, or create one here.
              </>
            }
            action={
              <Button href={cloudformationRoutes.createStack} onFollow={follow}>
                Create stack
              </Button>
            }
          />,
        ),
      },
      sorting: { defaultState: { sortingColumn: { sortingField: NAME_FIELD } } },
      selection: { trackBy: NAME_FIELD },
    });

  const selected = collectionProps.selectedItems?.[0];

  const columns: TableProps.ColumnDefinition<Stack>[] = [
    {
      id: "name",
      header: "Name",
      sortingField: NAME_FIELD,
      isRowHeader: true,
      cell: (stack) => (
        <Link href={cloudformationRoutes.stack(stack.StackName ?? "")} onFollow={follow}>
          {stack.StackName}
        </Link>
      ),
    },
    {
      id: "status",
      header: "Status",
      cell: (stack) => <StackStatus status={stack.StackStatus} reason={stack.StackStatusReason} />,
    },
    {
      id: "created",
      header: "Created",
      sortingField: "CreationTime",
      cell: (stack) => formatDate(stack.CreationTime),
    },
    {
      id: "updated",
      header: "Updated",
      sortingField: "LastUpdatedTime",
      cell: (stack) => formatDate(stack.LastUpdatedTime),
    },
  ];

  const barActions: BarAction[] = [
    refreshAction(stacks),
    { id: "delete", text: "Delete", disabled: !selected, onClick: () => setDeleting(true) },
    { id: "create", text: "Create stack", primary: true, href: cloudformationRoutes.createStack },
  ];

  const header = (
    <ListHeader
      title='Stacks'
      count={stacks.data?.length}
      description='Stacks that CDK or the AWS CLI deployed to Floci: events, resources and outputs.'
      actions={<ActionBar compact={compact} actions={barActions} />}
    />
  );

  return (
    <div ref={ref}>
      <Table
        {...collectionProps}
        variant='full-page'
        selectionType='single'
        ariaLabels={selectionLabels<Stack>("stack", (stack) => stack.StackName ?? "")}
        trackBy={NAME_FIELD}
        items={items}
        loading={stacks.isLoading}
        loadingText='Loading stacks'
        columnDefinitions={columns}
        wrapLines={compact}
        header={header}
        filter={
          <ListFilter {...filterProps} label='Find stacks by name' count={filteredItemsCount} />
        }
        pagination={<Pagination {...paginationProps} />}
      />
      {deleting && selected?.StackName && (
        <DeleteStackModal
          stack={selected.StackName}
          onDismiss={() => setDeleting(false)}
          onDone={() => {
            setDeleting(false);
            actions.setSelectedItems([]);
          }}
        />
      )}
    </div>
  );
}
