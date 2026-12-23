import { ListHeader } from "@shared/components/ListHeader.tsx";
import { useState } from "react";
import { useCollectionParams } from "@shared/hooks/useCollectionParams.ts";
import Button from "@cloudscape-design/components/button";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import { ActionBar, refreshAction, type BarAction } from "@shared/components/ActionBar.tsx";
import { Figure, FigureHeader } from "@shared/components/Figure.tsx";
import { ListFilter } from "@shared/components/ListFilter.tsx";
import Table, { TwoLineCell, type TableProps } from "@shared/components/ResponsiveTable.tsx";
import { ECSClient, ListClustersCommand } from "@aws-sdk/client-ecs";
import { countIn } from "@shared/aws.ts";
import { EmptyState, emptyOrError, type OtherRegions } from "@shared/components/TableStates.tsx";
import { pluralize } from "@localconsole/core/shared";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useHelpPanel } from "@shared/hooks/useHelpPanel.ts";
import { useFollow } from "@shared/hooks/useFollow.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { selectionLabels } from "@shared/tableAriaLabels.ts";
import { CreateClusterModal } from "../components/CreateClusterModal.tsx";
import { EcsHelp } from "../help.tsx";
import { DeleteClustersModal } from "../components/DeleteClustersModal.tsx";
import { type ClusterRow, ecsRoutes } from "@localconsole/core/ecs";
import { useClusters } from "../hooks/useClusters.ts";
import { ecsClusterCrumbs } from "../routes.ts";

const NAME_FIELD = "name";

const clustersElsewhere: OtherRegions = {
  noun: "cluster",
  count: countIn(
    ECSClient,
    async (ecs) => (await ecs.send(new ListClustersCommand({}))).clusterArns?.length ?? 0,
  ),
};

export function ClusterList() {
  useBreadcrumbs(ecsClusterCrumbs);
  useHelpPanel(EcsHelp);
  const follow = useFollow();
  const { ref, compact } = useIsCompact();
  const clusters = useClusters();
  const [modal, setModal] = useState<"create" | "delete">();

  const createButton = <Button onClick={() => setModal("create")}>Create cluster</Button>;

  const { items, collectionProps, filterProps, paginationProps, filteredItemsCount, actions } =
    useCollectionParams<ClusterRow>(clusters.data ?? [], {
      filtering: {
        empty: emptyOrError(
          clusters,
          <EmptyState title='No clusters' otherRegions={clustersElsewhere} action={createButton} />,
        ),
      },
      sorting: { defaultState: { sortingColumn: { sortingField: NAME_FIELD } } },
      selection: { trackBy: NAME_FIELD },
    });

  const selected = collectionProps.selectedItems ?? [];
  const finishDelete = () => {
    setModal(undefined);
    actions.setSelectedItems([]);
  };

  const nameLink = (cluster: ClusterRow) => (
    <Link href={ecsRoutes.cluster(cluster.name)} onFollow={follow}>
      {cluster.name}
    </Link>
  );
  const nameColumn: TableProps.ColumnDefinition<ClusterRow> = {
    id: "name",
    header: "Cluster",
    sortingField: NAME_FIELD,
    isRowHeader: true,
    cell: nameLink,
  };
  const figureColumn = (
    id: keyof ClusterRow & string,
    header: string,
    value: (cluster: ClusterRow) => number,
  ): TableProps.ColumnDefinition<ClusterRow> => ({
    id,
    header: <FigureHeader>{header}</FigureHeader>,
    sortingField: id,
    cell: (cluster) => <Figure>{value(cluster)}</Figure>,
  });

  const wideColumns = [
    nameColumn,
    figureColumn("activeServices", "Services", (cluster) => cluster.activeServices),
    figureColumn("runningTasks", "Running tasks", (cluster) => cluster.runningTasks),
    figureColumn("pendingTasks", "Pending tasks", (cluster) => cluster.pendingTasks),
  ];
  const compactColumns: TableProps.ColumnDefinition<ClusterRow>[] = [
    {
      ...nameColumn,
      cell: (cluster) => (
        <TwoLineCell
          primary={nameLink(cluster)}
          secondary={[
            pluralize(cluster.activeServices, "service"),
            pluralize(cluster.runningTasks, "running task"),
          ]}
        />
      ),
    },
  ];

  const barActions: BarAction[] = [
    refreshAction(clusters),
    { id: "delete", text: "Delete", disabled: !selected.length, onClick: () => setModal("delete") },
    { id: "create", text: "Create cluster", primary: true, onClick: () => setModal("create") },
  ];

  const header = (
    <ListHeader
      title='Clusters'
      count={clusters.data?.length}
      description='Clusters group the services and tasks Floci runs as Docker containers.'
      showRegion
      actions={<ActionBar compact={compact} actions={barActions} />}
    />
  );

  return (
    <div ref={ref}>
      <Table
        {...collectionProps}
        variant='full-page'
        selectionType='multi'
        ariaLabels={selectionLabels<ClusterRow>("cluster", (item) => item.name)}
        trackBy={NAME_FIELD}
        items={items}
        loading={clusters.isLoading}
        loadingText='Loading clusters'
        columnDefinitions={compact ? compactColumns : wideColumns}
        wrapLines={compact}
        header={header}
        filter={
          <ListFilter {...filterProps} label='Find clusters by name' count={filteredItemsCount} />
        }
        pagination={<Pagination {...paginationProps} />}
      />
      {modal === "create" && <CreateClusterModal onDismiss={() => setModal(undefined)} />}
      {modal === "delete" && (
        <DeleteClustersModal
          names={selected.map((cluster) => cluster.name)}
          onDismiss={() => setModal(undefined)}
          onDone={finishDelete}
        />
      )}
    </div>
  );
}
