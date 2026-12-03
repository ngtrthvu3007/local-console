import type { ElastiCacheClient } from "@aws-sdk/client-elasticache";
import { bindClient } from "#shared/utils/bindClient.ts";
import { createCluster, deleteClusters, listClusters } from "./operations/clusters.ts";

// Chỉ phần AWS (cluster). Key Redis đi qua API của console server (server/src/routes/redis)
export const createElastiCacheService = (elasticache: ElastiCacheClient) =>
  bindClient(elasticache, { listClusters, createCluster, deleteClusters });
