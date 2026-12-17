import { describe, expect, it, vi } from "vitest";
import {
  DescribeCacheClustersCommand,
  DescribeReplicationGroupsCommand,
  ElastiCacheClient,
} from "@aws-sdk/client-elasticache";
import {
  addressText,
  composeConnectionString,
  connectionString,
  engineLabel,
  isTransitional,
  type Cluster,
} from "#services/elasticache/clusters.ts";
import {
  clusterNotFoundMessage,
  CLUSTER_STATUS_AVAILABLE,
  ENGINE_LABELS,
  FAILED_STATUSES,
  MEMCACHED_ENGINE,
} from "#services/elasticache/constants.ts";
import { listClusters } from "#services/elasticache/operations/clusters.ts";
import { elasticacheRoutes } from "#services/elasticache/paths.ts";

const GROUP = {
  ReplicationGroupId: "orders",
  Engine: "valkey",
  Status: "available",
  NodeGroups: [
    {
      PrimaryEndpoint: { Address: "localhost", Port: 6379 },
      NodeGroupMembers: [{ CacheClusterId: "orders-001", CurrentRole: "primary" }],
    },
  ],
};
const MEMBER = {
  CacheClusterId: "orders-001",
  ReplicationGroupId: "orders",
  CacheClusterStatus: "available",
};
const STANDALONE = {
  CacheClusterId: "sessions",
  Engine: "redis",
  CacheClusterStatus: "creating",
  CacheNodes: [{ CacheNodeId: "0001", Endpoint: { Address: "localhost", Port: 6380 } }],
};
const MEMCACHED = { CacheClusterId: "legacy", Engine: "memcached" };

function fakeClient() {
  const client = new ElastiCacheClient({});
  vi.spyOn(client, "send").mockImplementation(async (command: unknown) =>
    command instanceof DescribeReplicationGroupsCommand
      ? { ReplicationGroups: [GROUP] }
      : command instanceof DescribeCacheClustersCommand
        ? { CacheClusters: [MEMBER, STANDALONE, MEMCACHED] }
        : {},
  );
  return client;
}

describe("listClusters", () => {
  it("lists replication groups and standalone clusters, without their members or Memcached", async () => {
    const clusters = await listClusters(fakeClient());

    expect(clusters.map((cluster) => [cluster.id, cluster.kind])).toEqual([
      ["orders", "replication-group"],
      ["sessions", "cache-cluster"],
    ]);
    expect(clusters[0].endpoint).toEqual({ host: "localhost", port: 6379 });
    expect(clusters[0].nodes).toEqual([{ id: "orders-001", role: "primary", status: "available" }]);
    expect(clusters[1].endpoint).toEqual({ host: "localhost", port: 6380 });
    expect(clusters[1].nodes).toEqual([{ id: "sessions-0001", status: undefined }]);
  });
});

describe("addressText", () => {
  it("joins host and port", () => {
    expect(addressText({ host: "localhost", port: 6379 })).toBe("localhost:6379");
  });
});

describe("connection strings", () => {
  const address = { host: "localhost.floci.io", port: 6380 };

  it("points at the endpoint Floci returns", () => {
    expect(connectionString(address)).toBe("redis://localhost.floci.io:6380");
  });

  it("points compose containers at Floci's host on the same port", () => {
    expect(composeConnectionString(address, "http://floci:4566")).toBe("redis://floci:6380");
  });

  it("names the missing cluster", () => {
    expect(clusterNotFoundMessage("orders")).toBe("Cluster orders not found.");
  });
});

describe("engineLabel", () => {
  it("names the engines AWS names and keeps any other as Floci returns it", () => {
    expect(engineLabel("valkey")).toBe(ENGINE_LABELS.valkey);
    expect(engineLabel("redis")).toBe(ENGINE_LABELS.redis);
    expect(engineLabel(MEMCACHED_ENGINE)).toBe(MEMCACHED_ENGINE);
  });
});

describe("isTransitional", () => {
  const withStatus = (status: string): Cluster => ({
    id: "orders",
    kind: "replication-group",
    engine: "valkey",
    status,
    clusterMode: false,
    nodes: [],
  });

  it("polls only while the status is changing", () => {
    expect(isTransitional(withStatus(CLUSTER_STATUS_AVAILABLE))).toBe(false);
    for (const status of FAILED_STATUSES) {
      expect(isTransitional(withStatus(status)), status).toBe(false);
    }
    expect(isTransitional(withStatus("creating"))).toBe(true);
    expect(isTransitional(withStatus("deleting"))).toBe(true);
  });
});

describe("elasticacheRoutes", () => {
  it("builds the cluster path", () => {
    expect(elasticacheRoutes.cluster("orders")).toBe("/elasticache/clusters/orders");
  });
});
