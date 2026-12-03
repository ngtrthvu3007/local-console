import { fillPath, servicePath } from "#shared/utils/paths.ts";

export const ELASTICACHE_SERVICE_ID = "elasticache";

export const CLUSTER_TABS = { keys: "keys", details: "details" } as const;

export const SEARCH_PARAMS = { key: "key" } as const;

export const ELASTICACHE_ROUTE_PATTERNS = {
  clusters: "clusters",
  createCluster: "clusters/create",
  cluster: "clusters/:cluster",
} as const;

const fullPath = servicePath(ELASTICACHE_SERVICE_ID);

export const elasticacheRoutes = {
  clusters: fullPath(ELASTICACHE_ROUTE_PATTERNS.clusters),
  createCluster: fullPath(ELASTICACHE_ROUTE_PATTERNS.createCluster),
  cluster: (cluster: string) => fillPath(fullPath(ELASTICACHE_ROUTE_PATTERNS.cluster), { cluster }),
};
