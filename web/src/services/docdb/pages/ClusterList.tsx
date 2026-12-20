import { RegionName } from "@shared/components/RegionName.tsx";
import { PinServiceButton } from "@shared/components/PinServiceButton.tsx";
import { useState } from "react";
import { useCollectionParams } from "@shared/hooks/useCollectionParams.ts";
import Button from "@cloudscape-design/components/button";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import { ActionBar, refreshAction, type BarAction } from "@shared/components/ActionBar.tsx";
import { Figure, FigureHeader } from "@shared/components/Figure.tsx";
import { ListFilter } from "@shared/components/ListFilter.tsx";
import Table, { TwoLineCell, type TableProps } from "@shared/components/ResponsiveTable.tsx";
import { StatusBadge } from "@shared/components/StatusBadge.tsx";
import { RDSClient } from "@aws-sdk/client-rds";
import { createDocDbService } from "@localconsole/core/docdb";
import { countIn } from "@shared/aws.ts";
import { EmptyState, emptyOrError, type OtherRegions } from "@shared/components/TableStates.tsx";
import { NOT_AVAILABLE, pluralize } from "@localconsole/core/shared";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useHelpPanel } from "@shared/hooks/useHelpPanel.ts";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { useFollow } from "@shared/hooks/useFollow.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { selectionLabels } from "@shared/tableAriaLabels.ts";
import { type ClusterRow, docdbRoutes } from "@localconsole/core/docdb";
import { DeleteClustersModal } from "../components/DeleteClustersModal.tsx";
import { DocDbHelp } from "../help.tsx";
import { CLUSTER_STATUS_STYLES } from "../constants.ts";
import { useClusters } from "../hooks/useClusters.ts";
import { docdbBaseCrumbs } from "../routes.ts";

const ID_FIELD = "id";

const endpointText = (cluster: ClusterRow) =>
  cluster.endpoint ? `${cluster.endpoint}:${cluster.port}` : NOT_AVAILABLE;

const clustersElsewhere: OtherRegions = {
  noun: "cluster",
  count: countIn(RDSClient, async (rds) => (await createDocDbService(rds).listClusters()).length),
};

export function ClusterList() {
  useBreadcrumbs(docdbBaseCrumbs);
  useHelpPanel(DocDbHelp);
  const follow = useFollow();
  const { ref, compact } = useIsCompact();
  const { region } = useLoadedConfig();
  const clusters = useClusters();
  const [deleting, setDeleting] = useState(false);

  const createButton = (
    <Button href={docdbRoutes.createCluster} onFollow={follow}>
      Create cluster
    </Button>
  );

  const { items, collectionProps, filterProps, paginationProps, filteredItemsCount, actions } =
    useCollectionParams<ClusterRow>(clusters.data ?? [], {
      filtering: {
        empty: emptyOrError(
          clusters,
          <EmptyState
            title='No clusters'
            otherRegions={clustersElsewhere}
            description={<>You don't have any DocumentDB clusters in <RegionName region={region} />.</>}
            action={createButton}
          />,
        ),
      },
      sorting: { defaultState: { sortingColumn: { sortingField: ID_FIELD } } },
      selection: { trackBy: ID_FIELD },
    });
  const selected = collectionProps.selectedItems ?? [];

  const idLink = (cluster: ClusterRow) => (
    <Link href={docdbRoutes.cluster(cluster.id)} onFollow={follow}>
      {cluster.id}
    </Link>
  );
  const idColumn: TableProps.ColumnDefinition<ClusterRow> = {
    id: "id",
    header: "Cluster",
    sortingField: ID_FIELD,
    isRowHeader: true,
    cell: idLink,
  };
  const statusColumn: TableProps.ColumnDefinition<ClusterRow> = {
    id: "status",
    header: "Status",
    cell: (cluster) => <StatusBadge status={cluster.status} styles={CLUSTER_STATUS_STYLES} />,
  };

  const wideColumns: TableProps.ColumnDefinition<ClusterRow>[] = [
    idColumn,
    statusColumn,
    {
      id: "instances",
      header: <FigureHeader>Instances</FigureHeader>,
      cell: (cluster) => <Figure>{cluster.instances.length}</Figure>,
    },
    { id: "endpoint", header: "Endpoint", cell: endpointText },
  ];
  const compactColumns: TableProps.ColumnDefinition<ClusterRow>[] = [
    {
      ...idColumn,
      cell: (cluster) => (
        <TwoLineCell
          primary={idLink(cluster)}
          secondary={[pluralize(cluster.instances.length, "instance"), endpointText(cluster)]}
        />
      ),
    },
    statusColumn,
  ];

  const barActions: BarAction[] = [
    refreshAction(clusters),
    { id: "delete", text: "Delete", disabled: !selected.length, onClick: () => setDeleting(true) },
    { id: "create", text: "Create cluster", primary: true, href: docdbRoutes.createCluster },
  ];

  return (
    <div ref={ref}>
      <Table
        {...collectionProps}
        variant='full-page'
        selectionType='multi'
        ariaLabels={selectionLabels<ClusterRow>("cluster", (item) => item.id)}
        trackBy={ID_FIELD}
        items={items}
        loading={clusters.isLoading}
        loadingText='Loading clusters'
        columnDefinitions={compact ? compactColumns : wideColumns}
        wrapLines={compact}
        header={
          <Header
            variant='awsui-h1-sticky'
            info={<PinServiceButton />}
            counter={clusters.data ? `(${clusters.data.length})` : undefined}
            description={<>MongoDB-compatible clusters Floci runs as MongoDB containers.<br />Region: <RegionName region={region} />.</>}
            actions={<ActionBar compact={compact} actions={barActions} />}
          >
            Clusters
          </Header>
        }
        filter={
          <ListFilter {...filterProps} label='Find clusters by name' count={filteredItemsCount} />
        }
        pagination={<Pagination {...paginationProps} />}
      />
      {deleting && (
        <DeleteClustersModal
          clusters={selected}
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
