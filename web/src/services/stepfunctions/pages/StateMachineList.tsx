import Button from "@cloudscape-design/components/button";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import { ListStateMachinesCommand, SFNClient } from "@aws-sdk/client-sfn";
import { ActionBar, type BarAction, refreshAction, RegionName } from "@shared/components";
import {
  emptyOrError,
  EmptyState,
  ListFilter,
  ListHeader,
  type OtherRegions,
  Table,
  type TableProps,
  TwoLineCell,
} from "@shared/components/table";
import {
  useBreadcrumbs,
  useCollectionParams,
  useFollow,
  useHelpPanel,
  useIsCompact,
  useLoadedConfig,
} from "@shared/hooks";
import { countIn } from "@shared/aws.ts";
import { formatDate } from "@localconsole/core/shared";
import { useStateMachines } from "../hooks/useStateMachines.ts";
import { StepFunctionsHelp } from "../help.tsx";
import { stepfunctionsRoutes, type StateMachine } from "@localconsole/core/stepfunctions";
import { stateMachinesCrumbs } from "../routes.ts";
import { STATE_MACHINE_TYPE_LABELS } from "../constants.ts";

const NAME_FIELD = "name";
const CREATE_TEXT = "Create state machine";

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
            description={
              <>
                You don't have any state machines in <RegionName region={region} />.
              </>
            }
            action={
              <Button href={stepfunctionsRoutes.createStateMachine} onFollow={follow}>
                {CREATE_TEXT}
              </Button>
            }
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

  const barActions: BarAction[] = [
    refreshAction(machines),
    {
      id: "create",
      text: CREATE_TEXT,
      primary: true,
      href: stepfunctionsRoutes.createStateMachine,
    },
  ];

  const header = (
    <ListHeader
      title='State machines'
      count={machines.data?.length}
      description='Workflows deployed to Floci. Start an execution and follow it step by step.'
      actions={<ActionBar compact={compact} actions={barActions} />}
    />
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
