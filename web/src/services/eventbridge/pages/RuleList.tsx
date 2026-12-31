import { useState } from "react";
import { useSearchParams } from "react-router";
import Button from "@cloudscape-design/components/button";
import Grid from "@cloudscape-design/components/grid";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import Select from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { ActionBar, type BarAction, EnabledStatus, refreshAction } from "@shared/components";
import {
  emptyOrError,
  EmptyState,
  Figure,
  FigureHeader,
  ListFilter,
  ListHeader,
  selectionLabels,
  Table,
  type TableProps,
  TwoLineCell,
} from "@shared/components/table";
import {
  notifyBulkOutcome,
  useBreadcrumbs,
  useCollectionParams,
  useFollow,
  useHelpPanel,
  useIsCompact,
} from "@shared/hooks";
import { pluralize } from "@localconsole/core/shared";
import { FILTER_GRID } from "@shared/constants.ts";
import { BusSenders } from "../components/BusSenders.tsx";
import { EventBridgeHelp } from "../help.tsx";
import { DeleteRulesModal } from "../components/DeleteRulesModal.tsx";
import { enableDisableActions } from "../components/enableDisableActions.ts";
import {
  DEFAULT_BUS_NAME,
  RULE_TYPES,
  ruleType,
  type RuleRow,
  SEARCH_PARAMS,
  eventbridgeRoutes,
} from "@localconsole/core/eventbridge";
import { useBuses } from "../hooks/useBuses.ts";
import { useRules, useSetRulesEnabled } from "../hooks/useRules.ts";
import { rulesCrumbs } from "../routes.ts";

const NAME_FIELD = "name";

export function RuleList() {
  useBreadcrumbs(rulesCrumbs);
  useHelpPanel(EventBridgeHelp);
  const follow = useFollow();
  const { ref, compact } = useIsCompact();
  const [searchParams, setSearchParams] = useSearchParams();
  const bus = searchParams.get(SEARCH_PARAMS.bus) ?? DEFAULT_BUS_NAME;
  const buses = useBuses();
  const rules = useRules(bus);
  const setEnabled = useSetRulesEnabled();
  const [deleting, setDeleting] = useState(false);

  // For a missing bus, Floci before 2.8.0 returns an empty list and later ones an error like AWS
  const unknownBus = Boolean(buses.data) && !buses.data?.some((item) => item.name === bus);
  const createBus = unknownBus ? undefined : bus;
  const rows = unknownBus ? undefined : rules.data;
  const busArn = buses.data?.find((item) => item.name === bus)?.arn ?? "";

  const createButton = (
    <Button href={eventbridgeRoutes.createRule(createBus)} onFollow={follow}>
      Create rule
    </Button>
  );

  const { items, collectionProps, filterProps, paginationProps, filteredItemsCount, actions } =
    useCollectionParams<RuleRow>(rows ?? [], {
      filtering: {
        empty: unknownBus ? (
          <EmptyState
            title={`Event bus ${bus} not found`}
            description="It may have been deleted, the name is wrong, or it's in another region."
            action={
              <Button href={eventbridgeRoutes.buses} onFollow={follow}>
                View event buses
              </Button>
            }
          />
        ) : (
          emptyOrError(
            rules,
            <EmptyState
              title='No rules'
              description={`The ${bus} bus has no rules.`}
              action={createButton}
            />,
          )
        ),
      },
      sorting: { defaultState: { sortingColumn: { sortingField: NAME_FIELD } } },
      selection: { trackBy: NAME_FIELD },
    });

  const selected = collectionProps.selectedItems ?? [];

  const changeBus = (name: string) => {
    actions.setSelectedItems([]);
    setSearchParams(name === DEFAULT_BUS_NAME ? {} : { [SEARCH_PARAMS.bus]: name });
  };
  const finishDelete = () => {
    setDeleting(false);
    actions.setSelectedItems([]);
  };
  const setState = (enabled: boolean) =>
    setEnabled.mutate(
      { rules: selected, enabled },
      notifyBulkOutcome({
        success: (result) =>
          `${enabled ? "Enabled" : "Disabled"} ${pluralize(result.count, "rule")}`,
        errorHeader: `Couldn't ${enabled ? "enable" : "disable"}`,
      }),
    );

  const nameLink = (rule: RuleRow) => (
    <Link href={eventbridgeRoutes.rule(rule.bus, rule.name)} onFollow={follow}>
      {rule.name}
    </Link>
  );
  const nameColumn: TableProps.ColumnDefinition<RuleRow> = {
    id: "name",
    header: "Name",
    sortingField: NAME_FIELD,
    isRowHeader: true,
    cell: nameLink,
  };
  const wideColumns: TableProps.ColumnDefinition<RuleRow>[] = [
    nameColumn,
    { id: "type", header: "Type", cell: (rule) => RULE_TYPES[ruleType(rule)] },
    { id: "state", header: "State", cell: (rule) => <EnabledStatus enabled={rule.enabled} /> },
    {
      id: "targets",
      header: <FigureHeader>Targets</FigureHeader>,
      sortingField: "targets",
      cell: (rule) => <Figure>{rule.targets.toLocaleString()}</Figure>,
    },
  ];
  const compactColumns: TableProps.ColumnDefinition<RuleRow>[] = [
    {
      ...nameColumn,
      cell: (rule) => (
        <TwoLineCell
          primary={
            <SpaceBetween size='xs' direction='horizontal'>
              {nameLink(rule)}
              <EnabledStatus enabled={rule.enabled} />
            </SpaceBetween>
          }
          secondary={[RULE_TYPES[ruleType(rule)], pluralize(rule.targets, "target")]}
        />
      ),
    },
  ];

  const barActions: BarAction[] = [
    refreshAction(rules, buses),
    ...enableDisableActions(selected.length, setEnabled.isPending, setState),
    { id: "delete", text: "Delete", disabled: !selected.length, onClick: () => setDeleting(true) },
    {
      id: "create",
      text: "Create rule",
      primary: true,
      href: eventbridgeRoutes.createRule(createBus),
    },
  ];

  const busOptions = (buses.data ?? [{ name: bus }]).map(({ name }) => ({ value: name }));

  const header = (
    <ListHeader
      title='Rules'
      count={rows?.length}
      description='Rules match events on a bus and send them to targets.'
      actions={<ActionBar compact={compact} actions={barActions} />}
    />
  );

  const filter = (
    <Grid gridDefinition={FILTER_GRID}>
      <ListFilter {...filterProps} label='Find rules by name' count={filteredItemsCount} />
      <Select
        ariaLabel='Event bus'
        selectedOption={{ value: bus, label: `Event bus: ${bus}` }}
        options={busOptions}
        onChange={({ detail }) => changeBus(detail.selectedOption.value ?? DEFAULT_BUS_NAME)}
      />
    </Grid>
  );

  return (
    <div ref={ref}>
      <Table
        {...collectionProps}
        variant='full-page'
        selectionType='multi'
        ariaLabels={selectionLabels<RuleRow>("rule", (rule) => rule.name)}
        trackBy={NAME_FIELD}
        items={items}
        loading={rules.isLoading}
        loadingText='Loading rules'
        columnDefinitions={compact ? compactColumns : wideColumns}
        wrapLines={compact}
        header={header}
        filter={filter}
        pagination={<Pagination {...paginationProps} />}
      />
      {!unknownBus && busArn && <BusSenders busArn={busArn} />}
      {deleting && (
        <DeleteRulesModal
          rules={selected}
          onDismiss={() => setDeleting(false)}
          onDone={finishDelete}
        />
      )}
    </div>
  );
}
