import { RegionName } from "@shared/components/RegionName.tsx";
import { PinServiceButton } from "@shared/components/PinServiceButton.tsx";
import { selectionLabels } from "@shared/tableAriaLabels.ts";
import { useState } from "react";
import { useCollectionParams } from "@shared/hooks/useCollectionParams.ts";
import Button from "@cloudscape-design/components/button";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { ListFilter } from "@shared/components/ListFilter.tsx";
import Table, { TwoLineCell, type TableProps } from "@shared/components/ResponsiveTable.tsx";
import { ActionBar, refreshAction, type BarAction } from "@shared/components/ActionBar.tsx";
import { copyable } from "@shared/components/CopyButton.tsx";
import { Figure, FigureHeader } from "@shared/components/Figure.tsx";
import { ElastiCacheClient } from "@aws-sdk/client-elasticache";
import { countIn } from "@shared/aws.ts";
import { EmptyState, emptyOrError, type OtherRegions } from "@shared/components/TableStates.tsx";
import { DETAIL_SEPARATOR, pluralize } from "@localconsole/core/shared";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useHelpPanel } from "@shared/hooks/useHelpPanel.ts";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { useFollow } from "@shared/hooks/useFollow.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { ClusterStatus } from "../components/ClusterStatus.tsx";
import { ElastiCacheHelp } from "../help.tsx";
import { DeleteClustersModal } from "../components/DeleteClustersModal.tsx";
import {
  createElastiCacheService,
  addressText,
  engineLabel,
  type Cluster,
  elasticacheRoutes,
} from "@localconsole/core/elasticache";
import { useClusters } from "../hooks/useClusters.ts";
import { elasticacheBaseCrumbs } from "../routes.ts";

const ID_FIELD = "id";

function ClusterName({
  cluster,
  follow,
}: {
  cluster: Cluster;
  follow: ReturnType<typeof useFollow>;
}) {
  return (
    <SpaceBetween direction='horizontal' size='xs' alignItems='center'>
      <Link href={elasticacheRoutes.cluster(cluster.id)} onFollow={follow}>
        {cluster.id}
      </Link>
      <ClusterStatus status={cluster.status} />
    </SpaceBetween>
  );
}

const EndpointCell = ({ cluster }: { cluster: Cluster }) =>
  copyable(cluster.endpoint && addressText(cluster.endpoint));

const clustersElsewhere: OtherRegions = {
  noun: "cluster",
  count: countIn(
    ElastiCacheClient,
    async (elasticache) => (await createElastiCacheService(elasticache).listClusters()).length,
  ),
};

export function ClusterList() {
  useBreadcrumbs(elasticacheBaseCrumbs);
  useHelpPanel(ElastiCacheHelp);
  const follow = useFollow();
  const { ref, compact } = useIsCompact();
  const { region } = useLoadedConfig();
  const clusters = useClusters();
  const [deleting, setDeleting] = useState(false);

  const createButton = (
    <Button variant='primary' href={elasticacheRoutes.createCluster} onFollow={follow}>
      Create cluster
    </Button>
  );

  const emptyState = emptyOrError(
    clusters,
    <EmptyState
      title='No clusters'
      otherRegions={clustersElsewhere}
      description={<>You don't have any clusters in <RegionName region={region} />.</>}
      action={createButton}
    />,
  );

  const { items, collectionProps, filterProps, paginationProps, filteredItemsCount, actions } =
    useCollectionParams<Cluster>(clusters.data ?? [], {
      filtering: {
        empty: emptyState,
      },
      sorting: { defaultState: { sortingColumn: { sortingField: ID_FIELD } } },
      selection: { trackBy: ID_FIELD },
    });

  const selected = collectionProps.selectedItems ?? [];
  const finishDelete = () => {
    setDeleting(false);
    actions.setSelectedItems([]);
  };

  const nameColumn: TableProps.ColumnDefinition<Cluster> = {
    id: "name",
    header: "Name",
    sortingField: ID_FIELD,
    isRowHeader: true,
    cell: (cluster) => <ClusterName cluster={cluster} follow={follow} />,
  };
  const engineColumn: TableProps.ColumnDefinition<Cluster> = {
    id: "engine",
    header: "Engine",
    cell: (cluster) => engineLabel(cluster.engine),
  };
  const wideColumns: TableProps.ColumnDefinition<Cluster>[] = [
    nameColumn,
    engineColumn,
    { id: "endpoint", header: "Endpoint", cell: (cluster) => <EndpointCell cluster={cluster} /> },
    {
      id: "nodes",
      header: <FigureHeader>Nodes</FigureHeader>,
      cell: (cluster) => <Figure>{cluster.nodes.length}</Figure>,
    },
  ];
  const compactColumns: TableProps.ColumnDefinition<Cluster>[] = [
    {
      ...nameColumn,
      cell: (cluster) => (
        <TwoLineCell
          primary={<ClusterName cluster={cluster} follow={follow} />}
          secondary={
            <SpaceBetween direction='horizontal' size='xxs' alignItems='center'>
              {cluster.endpoint && <EndpointCell cluster={cluster} />}
              {/* SpaceBetween needs keyed children: wrap bare text in an element */}
              {cluster.endpoint && <span>{DETAIL_SEPARATOR}</span>}
              <span>{pluralize(cluster.nodes.length, "node")}</span>
            </SpaceBetween>
          }
        />
      ),
    },
    engineColumn,
  ];

  const barActions: BarAction[] = [
    refreshAction(clusters),
    { id: "delete", text: "Delete", disabled: !selected.length, onClick: () => setDeleting(true) },
    { id: "create", text: "Create cluster", primary: true, href: elasticacheRoutes.createCluster },
  ];

  const header = (
    <Header
      variant='awsui-h1-sticky'
      info={<PinServiceButton />}
      counter={clusters.data ? `(${clusters.data.length})` : undefined}
      description={<>Data in clusters is cleared when Floci restarts.<br />Region: <RegionName region={region} />.</>}
      actions={<ActionBar compact={compact} actions={barActions} />}
    >
      Clusters
    </Header>
  );

  const filter = (
    <ListFilter {...filterProps} label='Find clusters by name' count={filteredItemsCount} />
  );

  return (
    <div ref={ref}>
      <Table
        {...collectionProps}
        variant='full-page'
        selectionType='multi'
        ariaLabels={selectionLabels<Cluster>("cluster", (item) => item.id)}
        trackBy={ID_FIELD}
        items={items}
        loading={clusters.isLoading}
        loadingText='Loading clusters'
        columnDefinitions={compact ? compactColumns : wideColumns}
        wrapLines={compact}
        header={header}
        filter={filter}
        pagination={<Pagination {...paginationProps} />}
      />
      {deleting && (
        <DeleteClustersModal
          clusters={selected}
          onDismiss={() => setDeleting(false)}
          onDone={finishDelete}
        />
      )}
    </div>
  );
}
