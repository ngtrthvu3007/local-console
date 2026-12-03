export const ENGINE_LABELS: Record<string, string> = {
  valkey: "Valkey",
  redis: "Redis OSS",
};
export const DEFAULT_ENGINE = "valkey";
// AWS requires a node type; Floci ignores it and always runs valkey/valkey:8
export const CACHE_NODE_TYPE = "cache.t3.micro";
export const NODE_COUNT = 1;
export const MEMCACHED_ENGINE = "memcached";
// Same group name as AWS (id = ReplicationGroupId) so it links with CloudWatch Logs
export const ELASTICACHE_LOG_GROUP_PREFIX = "/aws/elasticache/cluster/";
export const engineLogGroup = (id: string) => `${ELASTICACHE_LOG_GROUP_PREFIX}${id}/engine-log`;

export const CLUSTER_NAME_MAX_LENGTH = 40;

export const CLUSTER_STATUS_AVAILABLE = "available";
export const FAILED_STATUSES = ["create-failed", "restore-failed", "incompatible-network"];
