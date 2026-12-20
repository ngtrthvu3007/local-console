import { RegionName } from "@shared/components/RegionName.tsx";
import { PinServiceButton } from "@shared/components/PinServiceButton.tsx";
import { useCollectionParams } from "@shared/hooks/useCollectionParams.ts";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import { ActionBar, refreshAction } from "@shared/components/ActionBar.tsx";
import { ListFilter } from "@shared/components/ListFilter.tsx";
import Table, { TwoLineCell, type TableProps } from "@shared/components/ResponsiveTable.tsx";
import { ListStateMachinesCommand, SFNClient } from "@aws-sdk/client-sfn";
import { countIn } from "@shared/aws.ts";
import { EmptyState, emptyOrError, type OtherRegions } from "@shared/components/TableStates.tsx";
import { formatDate } from "@localconsole/core/shared";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useHelpPanel } from "@shared/hooks/useHelpPanel.ts";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { useFollow } from "@shared/hooks/useFollow.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { useStateMachines } from "../hooks/useStateMachines.ts";
import { StepFunctionsHelp } from "../help.tsx";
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
  useHelpPanel(StepFunctionsHelp);
  const follow = useFollow();
  const { ref, compact } = useIsCompact();
  const { region } = useLoadedConfig();
  const machines = useStateMachines();

  const { items, collectionProps, filterProps, paginationProps, filteredItemsCount } =
    useCollectionParams<StateMachine>(machines.data ?? [], {
      filtering: {
        empty: emptyOrError(
          machines,
          <EmptyState
            title='No state machines'
            otherRegions={stateMachinesElsewhere}
            description={<>You don't have any state machines in <RegionName region={region} />. Deploy one with CDK or the AWS CLI.</>}
          />,
        ),
      },
      sorting: { defaultState: { sortingColumn: { sortingField: NAME_FIELD } } },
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
      info={<PinServiceButton />}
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
          <ListFilter
            {...filterProps}
            label='Find state machines by name'
            count={filteredItemsCount}
          />
        }
        pagination={<Pagination {...paginationProps} />}
      />
    </div>
  );
}
