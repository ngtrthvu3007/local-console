import { useState } from "react";
import { useCollection } from "@cloudscape-design/collection-hooks";
import type { GroupType } from "@aws-sdk/client-cognito-identity-provider";
import Button from "@cloudscape-design/components/button";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import SpaceBetween from "@cloudscape-design/components/space-between";
import TextFilter from "@cloudscape-design/components/text-filter";
import { ActionBar, refreshAction, type BarAction } from "@shared/components/ActionBar.tsx";
import { BulkActionModal } from "@shared/components/BulkActionModal.tsx";
import { Figure, FigureHeader } from "@shared/components/Figure.tsx";
import Table, { TwoLineCell, type TableProps } from "@shared/components/ResponsiveTable.tsx";
import { EmptyState, emptyOrError, noMatchState } from "@shared/components/TableStates.tsx";
import { NOT_AVAILABLE } from "@localconsole/core/shared";
import { TABLE_PAGE_SIZE } from "@shared/constants.ts";
import { useFollow } from "@shared/hooks/useFollow.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { selectionLabels } from "@shared/tableAriaLabels.ts";
import { useDeleteGroups, useGroups } from "../hooks/useGroups.ts";
import { cognitoRoutes } from "@localconsole/core/cognito";
import { CreateGroupModal } from "./CreateGroupModal.tsx";

const NAME_FIELD = "GroupName";

export function GroupsTab({ poolId }: { poolId: string }) {
  const follow = useFollow();
  const { ref, compact } = useIsCompact();
  const groups = useGroups(poolId);
  const deleteGroups = useDeleteGroups(poolId);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const { items, collectionProps, filterProps, paginationProps, filteredItemsCount, actions } =
    useCollection<GroupType>(groups.data ?? [], {
      filtering: {
        empty: emptyOrError(
          groups,
          <EmptyState
            title='No groups'
            description='Create a group to put users in the cognito:groups claim.'
            action={<Button onClick={() => setCreating(true)}>Create group</Button>}
          />,
        ),
        noMatch: noMatchState(() => actions.setFiltering("")),
        filteringFunction: (group, text) =>
          [group.GroupName, group.Description].some((value) =>
            value?.toLowerCase().includes(text.toLowerCase()),
          ),
      },
      sorting: { defaultState: { sortingColumn: { sortingField: NAME_FIELD } } },
      pagination: { pageSize: TABLE_PAGE_SIZE },
      selection: { trackBy: NAME_FIELD },
    });

  const selected = collectionProps.selectedItems ?? [];
  const selectedNames = selected.flatMap((group) => (group.GroupName ? [group.GroupName] : []));

  const nameLink = (group: GroupType) =>
    group.GroupName ? (
      <Link href={cognitoRoutes.group(poolId, group.GroupName)} onFollow={follow}>
        {group.GroupName}
      </Link>
    ) : (
      NOT_AVAILABLE
    );

  const precedence = (group: GroupType) => (
    <Figure>{group.Precedence?.toLocaleString() ?? NOT_AVAILABLE}</Figure>
  );

  const wideColumns: TableProps.ColumnDefinition<GroupType>[] = [
    { id: "name", header: "Name", sortingField: NAME_FIELD, isRowHeader: true, cell: nameLink },
    {
      id: "description",
      header: "Description",
      cell: (group) => group.Description || NOT_AVAILABLE,
    },
    {
      id: "precedence",
      header: <FigureHeader>Precedence</FigureHeader>,
      sortingField: "Precedence",
      cell: precedence,
    },
  ];

  const compactColumns: TableProps.ColumnDefinition<GroupType>[] = [
    {
      ...wideColumns[0],
      cell: (group) => (
        <TwoLineCell
          primary={
            <SpaceBetween size='xs' direction='horizontal'>
              {nameLink(group)}
              {precedence(group)}
            </SpaceBetween>
          }
          secondary={group.Description || NOT_AVAILABLE}
        />
      ),
    },
  ];

  const barActions: BarAction[] = [
    refreshAction(groups),
    { id: "delete", text: "Delete", disabled: !selected.length, onClick: () => setDeleting(true) },
    { id: "create", text: "Create group", primary: true, onClick: () => setCreating(true) },
  ];

  return (
    <div ref={ref}>
      <Table
        {...collectionProps}
        selectionType='multi'
        ariaLabels={selectionLabels<GroupType>("group", (group) => group.GroupName ?? "")}
        trackBy={NAME_FIELD}
        items={items}
        loading={groups.isLoading}
        loadingText='Loading groups'
        columnDefinitions={compact ? compactColumns : wideColumns}
        wrapLines={compact}
        header={
          <Header
            variant='h2'
            counter={groups.data ? `(${groups.data.length})` : undefined}
            actions={<ActionBar compact={compact} actions={barActions} />}
          >
            Groups
          </Header>
        }
        filter={
          <TextFilter
            {...filterProps}
            filteringPlaceholder='Find by name or description'
            filteringAriaLabel='Find by name or description'
            countText={`${filteredItemsCount ?? 0} matches`}
          />
        }
        pagination={<Pagination {...paginationProps} />}
      />
      {creating && <CreateGroupModal poolId={poolId} onDismiss={() => setCreating(false)} />}
      {deleting && (
        <BulkActionModal
          mutation={deleteGroups}
          items={selectedNames}
          lines={selectedNames}
          noun='group'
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
