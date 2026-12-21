import { RegionName } from "@shared/components/RegionName.tsx";
import { PinServiceButton } from "@shared/components/PinServiceButton.tsx";
import { useState } from "react";
import { useCollectionParams } from "@shared/hooks/useCollectionParams.ts";
import type { Instance } from "@aws-sdk/client-ec2";
import Button from "@cloudscape-design/components/button";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import Select from "@cloudscape-design/components/select";
import Grid, { type GridProps } from "@cloudscape-design/components/grid";
import { ActionBar, refreshAction, type BarAction } from "@shared/components/ActionBar.tsx";
import { ListFilter } from "@shared/components/ListFilter.tsx";
import Table, { TwoLineCell, type TableProps } from "@shared/components/ResponsiveTable.tsx";
import { StatusBadge } from "@shared/components/StatusBadge.tsx";
import { EC2Client } from "@aws-sdk/client-ec2";
import { createEc2Service } from "@localconsole/core/ec2";
import { countIn } from "@shared/aws.ts";
import {
  EmptyState,
  emptyOrError,
  noMatchState,
  type OtherRegions,
} from "@shared/components/TableStates.tsx";
import { containsText, NOT_AVAILABLE, formatDate } from "@localconsole/core/shared";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useHelpPanel } from "@shared/hooks/useHelpPanel.ts";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { useFollow } from "@shared/hooks/useFollow.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { selectionLabels } from "@shared/tableAriaLabels.ts";
import { useInstanceStateActions } from "../components/InstanceStateActions.tsx";
import { Ec2Help } from "../help.tsx";
import { STATE_FILTER_ALL, instanceId, instanceName, stateOf } from "@localconsole/core/ec2";
import { INSTANCE_STATE_STYLES, STATE_FILTER_OPTIONS } from "../constants.ts";
import { useInstances } from "../hooks/useInstances.ts";
import { ec2Routes } from "@localconsole/core/ec2";
import { ec2BaseCrumbs } from "../routes.ts";

const ID_FIELD = "InstanceId";
const LAUNCH_TIME_FIELD = "LaunchTime";
const FILTER_GRID: GridProps.ElementDefinition[] = [
  { colspan: { default: 12, xs: 8 } },
  { colspan: { default: 12, xs: 4 } },
];

const matchesText = (instance: Instance, text: string) =>
  containsText([instanceName(instance), instanceId(instance)], text);

const instancesElsewhere: OtherRegions = {
  noun: "instance",
  count: countIn(EC2Client, async (ec2) => (await createEc2Service(ec2).listInstances()).length),
};

export function InstanceList() {
  useBreadcrumbs(ec2BaseCrumbs);
  useHelpPanel(Ec2Help);
  const follow = useFollow();
  const { ref, compact } = useIsCompact();
  const { region } = useLoadedConfig();
  const instances = useInstances();
  const [state, setState] = useState(STATE_FILTER_ALL);

  const launchButton = (
    <Button variant='primary' href={ec2Routes.launchInstance} onFollow={follow}>
      Launch instance
    </Button>
  );

  const { items, collectionProps, filterProps, paginationProps, filteredItemsCount, actions } =
    useCollectionParams<Instance>(instances.data ?? [], {
      filtering: {
        empty: emptyOrError(
          instances,
          <EmptyState
            title='No instances'
            otherRegions={instancesElsewhere}
            description='Launch an instance, or create one with CDK, then refresh.'
            action={launchButton}
          />,
        ),
        noMatch: noMatchState(() => {
          actions.setFiltering("");
          setState(STATE_FILTER_ALL);
        }),
        // Filter state here, not beforehand: useCollection shows "No matches" only when the source list has items
        filteringFunction: (instance, text) =>
          (state === STATE_FILTER_ALL || stateOf(instance) === state) &&
          matchesText(instance, text),
      },
      sorting: {
        defaultState: { sortingColumn: { sortingField: LAUNCH_TIME_FIELD }, isDescending: true },
      },
      selection: { trackBy: ID_FIELD },
    });

  // selectedItems keeps the stale state, so the menu would lock wrongly after Stop / Start; read the fresh row
  const selectedId = collectionProps.selectedItems?.[0]?.InstanceId;
  const selected = instances.data?.find((instance) => instanceId(instance) === selectedId);
  const stateActions = useInstanceStateActions(selected);

  const nameCell = (instance: Instance) => (
    <Link href={ec2Routes.instance(instanceId(instance))} onFollow={follow}>
      {instanceName(instance)}
    </Link>
  );
  const nameColumn: TableProps.ColumnDefinition<Instance> = {
    id: "name",
    header: "Name",
    isRowHeader: true,
    cell: nameCell,
  };
  const stateColumn: TableProps.ColumnDefinition<Instance> = {
    id: "state",
    header: "State",
    cell: (instance) => <StatusBadge status={stateOf(instance)} styles={INSTANCE_STATE_STYLES} />,
  };

  const wideColumns: TableProps.ColumnDefinition<Instance>[] = [
    nameColumn,
    { id: "id", header: "Instance ID", sortingField: ID_FIELD, cell: instanceId },
    stateColumn,
    { id: "type", header: "Type", cell: (instance) => instance.InstanceType ?? NOT_AVAILABLE },
    {
      id: "launched",
      header: "Launch time",
      sortingField: LAUNCH_TIME_FIELD,
      cell: (instance) => formatDate(instance.LaunchTime),
    },
  ];

  const compactColumns: TableProps.ColumnDefinition<Instance>[] = [
    {
      ...nameColumn,
      cell: (instance) => (
        <TwoLineCell
          primary={nameCell(instance)}
          secondary={[instanceId(instance), instance.InstanceType, formatDate(instance.LaunchTime)]}
        />
      ),
    },
    stateColumn,
  ];

  const barActions: BarAction[] = [
    refreshAction(instances),
    { id: "launch", text: "Launch instance", primary: true, href: ec2Routes.launchInstance },
  ];

  const header = (
    <Header
      variant='awsui-h1-sticky'
      info={<PinServiceButton />}
      counter={instances.data ? `(${instances.data.length})` : undefined}
      description={<>EC2 instances running as containers in Floci.<br />Region: <RegionName region={region} />.</>}
      actions={
        <ActionBar
          compact={compact}
          actions={barActions}
          menuItems={stateActions.menuItems}
          onMenuItemClick={stateActions.onMenuItemClick}
        />
      }
    >
      Instances
    </Header>
  );

  return (
    <div ref={ref}>
      <Table
        {...collectionProps}
        variant='full-page'
        selectionType='single'
        ariaLabels={selectionLabels<Instance>("instance", instanceId)}
        trackBy={ID_FIELD}
        items={items}
        loading={instances.isLoading}
        loadingText='Loading instances'
        columnDefinitions={compact ? compactColumns : wideColumns}
        wrapLines={compact}
        header={header}
        filter={
          <Grid gridDefinition={FILTER_GRID}>
            <ListFilter
              {...filterProps}
              label='Find instances by name or ID'
              count={filteredItemsCount}
            />
            <Select
              selectedOption={STATE_FILTER_OPTIONS.find((option) => option.value === state) ?? null}
              options={STATE_FILTER_OPTIONS}
              onChange={({ detail }) => setState(detail.selectedOption.value ?? STATE_FILTER_ALL)}
              ariaLabel='Filter by state'
            />
          </Grid>
        }
        pagination={<Pagination {...paginationProps} />}
      />
      {stateActions.modal}
    </div>
  );
}
