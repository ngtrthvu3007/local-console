import { useCollectionParams } from "@shared/hooks/useCollectionParams.ts";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import TextFilter from "@cloudscape-design/components/text-filter";
import { ActionBar, refreshAction } from "@shared/components/ActionBar.tsx";
import Table, { TwoLineCell, type TableProps } from "@shared/components/ResponsiveTable.tsx";
import { ListStateMachinesCommand, SFNClient } from "@aws-sdk/client-sfn";
import { countIn } from "@shared/aws.ts";
import {
  EmptyState,
  emptyOrError,
  noMatchState,
  type OtherRegions,
} from "@shared/components/TableStates.tsx";
import { formatDate } from "@localconsole/core/shared";
import { TABLE_PAGE_SIZE } from "@shared/constants.ts";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { useFollow } from "@shared/hooks/useFollow.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { useStateMachines } from "../hooks/useStateMachines.ts";
import { stepfunctionsRoutes, type StateMachine } from "@localconsole/core/stepfunctions";
import { stateMachinesCrumbs } from "../routes.ts";
import { STATE_MACHINE_TYPE_LABELS } from "../constants.ts";

const NAME_FIELD = "name";

const stateMachinesElsewhere: OtherRegions = {
  noun: "state machine",
  count: countIn(
    SFNClient,
    async (sfn) => (await sfn.send(new ListStateMachinesCommand({}))).stateMachines?.length ?? 0,
  ),
};

export function StateMachineList() {
  useBreadcrumbs(stateMachinesCrumbs);
  const follow = useFollow();
  const { ref, compact } = useIsCompact();
  const { region } = useLoadedConfig();
  const machines = useStateMachines();

  const { items, collectionProps, filterProps, paginationProps, filteredItemsCount, actions } =
    useCollectionParams<StateMachine>(machines.data ?? [], {
      filtering: {
        empty: emptyOrError(
          machines,
          <EmptyState
            title='No state machines'
            otherRegions={stateMachinesElsewhere}
            description={`You don't have any state machines in ${region}. Deploy one with CDK or the AWS CLI.`}
          />,
        ),
        noMatch: noMatchState(() => actions.setFiltering("")),
      },
      sorting: { defaultState: { sortingColumn: { sortingField: NAME_FIELD } } },
      pagination: { pageSize: TABLE_PAGE_SIZE },
    });

  const nameLink = (machine: StateMachine) => (
    <Link href={stepfunctionsRoutes.stateMachine(machine.name)} onFollow={follow}>
      {machine.name}
    </Link>
  );
  const nameColumn: TableProps.ColumnDefinition<StateMachine> = {
    id: "name",
    header: "Name",
    sortingField: NAME_FIELD,
    isRowHeader: true,
    cell: nameLink,
  };
  const wideColumns: TableProps.ColumnDefinition<StateMachine>[] = [
    nameColumn,
    { id: "type", header: "Type", cell: (machine) => STATE_MACHINE_TYPE_LABELS[machine.type] },
    {
      id: "created",
      header: "Created",
      sortingField: "createdAt",
      cell: (machine) => formatDate(machine.createdAt),
    },
  ];
  const compactColumns: TableProps.ColumnDefinition<StateMachine>[] = [
    {
      ...nameColumn,
      cell: (machine) => (
        <TwoLineCell
          primary={nameLink(machine)}
          secondary={[STATE_MACHINE_TYPE_LABELS[machine.type], formatDate(machine.createdAt)]}
        />
      ),
    },
  ];

  const header = (
    <Header
      variant='awsui-h1-sticky'
      counter={machines.data ? `(${machines.data.length})` : undefined}
      description='Workflows deployed to Floci. Start an execution and follow it step by step.'
      actions={<ActionBar compact={compact} actions={[refreshAction(machines)]} />}
    >
      State machines
    </Header>
  );

  return (
    <div ref={ref}>
      <Table
        {...collectionProps}
        variant='full-page'
        trackBy={NAME_FIELD}
        items={items}
        loading={machines.isLoading}
        loadingText='Loading state machines'
        columnDefinitions={compact ? compactColumns : wideColumns}
        wrapLines={compact}
        header={header}
        filter={
          <TextFilter
            {...filterProps}
            filteringPlaceholder='Find state machines by name'
            filteringAriaLabel='Find state machines by name'
            countText={`${filteredItemsCount ?? 0} matches`}
          />
        }
        pagination={<Pagination {...paginationProps} />}
      />
    </div>
  );
}
