import { pageState } from "@shared/components/PageState.tsx";
import { ecsRoutes } from "@localconsole/core/ecs";
import type { useCluster } from "./hooks/useClusters.ts";

export const clusterPageState = (query: ReturnType<typeof useCluster>, name: string) =>
  pageState(query, {
    ready: Boolean(query.data),
    notFound: query.data === null,
    title: `Cluster ${name} not found`,
    backHref: ecsRoutes.clusters,
    backText: "View clusters",
  });
