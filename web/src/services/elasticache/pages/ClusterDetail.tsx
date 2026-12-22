import { useTabParam } from "@shared/hooks/useTabParam.ts";
import { pageState } from "@shared/components/PageState.tsx";
import { ActionBar, copyAction, type BarAction } from "@shared/components/ActionBar.tsx";
import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import ContentLayout from "@cloudscape-design/components/content-layout";
import Header from "@cloudscape-design/components/header";
import Tabs, { type TabsProps } from "@cloudscape-design/components/tabs";
import { DETAIL_SEPARATOR, nounFor } from "@localconsole/core/shared";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useHelpPanel } from "@shared/hooks/useHelpPanel.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { StackLink } from "@shared/StackLink.tsx";
import { DeleteClustersModal } from "../components/DeleteClustersModal.tsx";
import { ElastiCacheHelp } from "../help.tsx";
import { DetailsTab } from "../components/DetailsTab.tsx";
import { KeysTab } from "../components/KeysTab.tsx";
import {
  addressText,
  engineLabel,
  isTransitional,
  type Cluster,
  CLUSTER_TABS,
  elasticacheRoutes,
} from "@localconsole/core/elasticache";
import { useCluster } from "../hooks/useClusters.ts";
import { useServerInfo } from "../hooks/useRedis.ts";
import { clusterCrumbs } from "../routes.ts";

function clusterSummary(cluster: Cluster, keyCount?: number) {
  return [
    engineLabel(cluster.engine),
    cluster.endpoint && addressText(cluster.endpoint),
    keyCount !== undefined && `${keyCount.toLocaleString()} ${nounFor(keyCount, "key")}`,
  ]
    .filter(Boolean)
    .join(DETAIL_SEPARATOR);
}

export function ClusterDetail() {
  const { cluster: clusterId = "" } = useParams();
  const navigate = useNavigate();
  const [tab, setTab] = useTabParam(CLUSTER_TABS, CLUSTER_TABS.keys);
  const details = useCluster(clusterId);
  const cluster = details.data;
  const info = useServerInfo(clusterId, Boolean(cluster && !isTransitional(cluster)));
  const [deleting, setDeleting] = useState(false);
  const { ref, compact } = useIsCompact();

  useBreadcrumbs(clusterCrumbs(clusterId));
  useHelpPanel(ElastiCacheHelp);

  // Floci returns a list: a cluster missing from it (without an error) doesn't exist
  const state = pageState(details, {
    ready: Boolean(cluster),
    notFound: !cluster && !details.isError,
    title: `Cluster ${clusterId} not found`,
    backHref: elasticacheRoutes.clusters,
    backText: "View clusters",
  });
  if (state || !cluster) return state;

  const keyCount = info.data?.keys;
  const tabs: TabsProps.Tab[] = [
    {
      id: CLUSTER_TABS.keys,
      label: "Keys",
      content: <KeysTab cluster={cluster} keyCount={keyCount} />,
    },
    { id: CLUSTER_TABS.details, label: "Details", content: <DetailsTab cluster={cluster} /> },
  ];

  const { endpoint } = cluster;
  const barActions: BarAction[] = [
    copyAction("Copy endpoint", endpoint && addressText(endpoint), "endpoint"),
    { id: "delete", text: "Delete", onClick: () => setDeleting(true) },
  ];

  const header = (
    <Header
      variant='h1'
      description={
        <>
          {clusterSummary(cluster, keyCount)}
          {cluster.kind === "cache-cluster" && (
            <StackLink separated type='AWS::ElastiCache::CacheCluster' physicalId={cluster.id} />
          )}
        </>
      }
      actions={<ActionBar compact={compact} actions={barActions} />}
    >
      {cluster.id}
    </Header>
  );

  return (
    <div ref={ref}>
      <ContentLayout header={header}>
        <Tabs activeTabId={tab} tabs={tabs} onChange={({ detail }) => setTab(detail.activeTabId)} />
        {deleting && (
          <DeleteClustersModal
            clusters={[cluster]}
            onDismiss={() => setDeleting(false)}
            onDone={() => navigate(elasticacheRoutes.clusters)}
          />
        )}
      </ContentLayout>
    </div>
  );
}
