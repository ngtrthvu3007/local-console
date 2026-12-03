import type { ElastiCacheClient } from "@aws-sdk/client-elasticache";
import { bindClient } from "#shared/utils/bindClient.ts";
import { createCluster, deleteClusters, listClusters } from "./operations/clusters.ts";

export const createElastiCacheService = (elasticache: ElastiCacheClient) =>
  bindClient(elasticache, { listClusters, createCluster, deleteClusters });
