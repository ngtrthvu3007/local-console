import type { FlociNote } from "#shared/floci/version.ts";
import { formatBytes } from "#shared/utils/format.ts";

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

export const REDIS_URL_SCHEME = "redis://";

export const clusterNotFoundMessage = (cluster: string) => `Cluster ${cluster} not found.`;

export const CREATE_CLUSTER_NOTE = "One node, cluster mode off, no password.";
export const DELETE_CLUSTERS_WARNING =
  "Every key in these clusters is deleted. This can't be undone.";
export const RESET_PORT_NOTE: FlociNote = {
  text: "Floci keeps cache containers running after a reset: a cache created again can get a new port, so give your Redis client a timeout.",
  fixedIn: "2.7.0",
};

export const binaryValueNote = (bytes: number) =>
  `Binary or large value (${formatBytes(bytes)}) can't be edited here.`;
export const BINARY_ELEMENT_NOTE = "Binary value";
export const unsupportedKeyTitle = (type: string) => `Viewing ${type} keys isn't supported`;
export const UNSUPPORTED_KEY_NOTE = "You can still set its TTL or delete it.";
