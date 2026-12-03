import { fillPath, servicePath } from "#shared/utils/paths.ts";

export const DOCDB_SERVICE_ID = "docdb";

export const CLUSTER_TABS = { connectivity: "connectivity", instances: "instances" } as const;

export const DOCDB_ROUTE_PATTERNS = {
  clusters: "clusters",
  createCluster: "clusters/create",
  cluster: "clusters/:cluster",
} as const;

const fullPath = servicePath(DOCDB_SERVICE_ID);

export const docdbRoutes = {
  clusters: fullPath(DOCDB_ROUTE_PATTERNS.clusters),
  createCluster: fullPath(DOCDB_ROUTE_PATTERNS.createCluster),
  cluster: (cluster: string) => fillPath(fullPath(DOCDB_ROUTE_PATTERNS.cluster), { cluster }),
};
