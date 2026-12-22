import { PinServiceButton } from "@shared/components/PinServiceButton.tsx";
import { useState } from "react";
import { useCollectionParams } from "@shared/hooks/useCollectionParams.ts";
import Button from "@cloudscape-design/components/button";
import Grid from "@cloudscape-design/components/grid";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import SegmentedControl from "@cloudscape-design/components/segmented-control";
import { ActionBar, refreshAction, type BarAction } from "@shared/components/ActionBar.tsx";
import { ListFilter } from "@shared/components/ListFilter.tsx";
import Table, { type TableProps } from "@shared/components/ResponsiveTable.tsx";
import { EmptyState, emptyOrError } from "@shared/components/TableStates.tsx";
import { FILTER_GRID } from "@shared/constants.ts";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useHelpPanel } from "@shared/hooks/useHelpPanel.ts";
import { useFollow } from "@shared/hooks/useFollow.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { STATUS, type FamilyStatus, ecsRoutes } from "@localconsole/core/ecs";
import { REVISION_STATUS_STYLES } from "../constants.ts";
import { EcsHelp } from "../help.tsx";
import { useFamilies } from "../hooks/useTaskDefinitions.ts";
import { ecsTaskDefinitionCrumbs } from "../routes.ts";

interface FamilyRow {
  family: string;
}

const STATUS_OPTIONS: { id: FamilyStatus; text: string }[] = [
  { id: STATUS.active, text: REVISION_STATUS_STYLES.ACTIVE.label },
  { id: STATUS.inactive, text: REVISION_STATUS_STYLES.INACTIVE.label },
];

export function TaskDefinitionList() {
  useBreadcrumbs(ecsTaskDefinitionCrumbs);
  useHelpPanel(EcsHelp);
  const follow = useFollow();
  const { ref, compact } = useIsCompact();
  const [status, setStatus] = useState<FamilyStatus>(STATUS.active);
  const families = useFamilies(status);
  const rows = (families.data ?? []).map((family) => ({ family }));

  const createButton = (
    <Button href={ecsRoutes.createTaskDefinition()} onFollow={follow}>
      Create new task definition
    </Button>
  );

  const { items, collectionProps, filterProps, paginationProps, filteredItemsCount } =
    useCollectionParams<FamilyRow>(rows, {
      filtering: {
        empty: emptyOrError(
          families,
          <EmptyState
            title={
              status === STATUS.active ? "No task definitions" : "No inactive task definitions"
            }
            description='A task definition says which containers a task runs.'
            action={status === STATUS.active ? createButton : undefined}
          />,
        ),
      },
      sorting: { defaultState: { sortingColumn: { sortingField: "family" } } },
    });

  const columns: TableProps.ColumnDefinition<FamilyRow>[] = [
    {
      id: "family",
      header: "Family",
      sortingField: "family",
      isRowHeader: true,
      cell: (row) => (
        <Link href={ecsRoutes.family(row.family)} onFollow={follow}>
          {row.family}
        </Link>
      ),
    },
  ];

  const barActions: BarAction[] = [
    refreshAction(families),
    {
      id: "create",
      text: "Create new task definition",
      primary: true,
      href: ecsRoutes.createTaskDefinition(),
    },
  ];

  return (
    <div ref={ref}>
      <Table
        {...collectionProps}
        variant='full-page'
        items={items}
        loading={families.isLoading}
        loadingText='Loading task definitions'
        columnDefinitions={columns}
        header={
          <Header
            variant='awsui-h1-sticky'
            info={<PinServiceButton />}
            counter={families.data ? `(${families.data.length})` : undefined}
            description='Each family keeps its revisions; tasks and services run one revision.'
            actions={<ActionBar compact={compact} actions={barActions} />}
          >
            Task definitions
          </Header>
        }
        filter={
          <Grid gridDefinition={FILTER_GRID}>
            <ListFilter
              {...filterProps}
              label='Find task definitions by family'
              count={filteredItemsCount}
            />
            <SegmentedControl
              label='Status'
              selectedId={status}
              options={STATUS_OPTIONS}
              onChange={({ detail }) =>
                setStatus(detail.selectedId === STATUS.inactive ? STATUS.inactive : STATUS.active)
              }
            />
          </Grid>
        }
        pagination={<Pagination {...paginationProps} />}
      />
    </div>
  );
}
