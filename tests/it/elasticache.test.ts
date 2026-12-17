import {
  CreateReplicationGroupCommand,
  DeleteReplicationGroupCommand,
  DescribeCacheClustersCommand,
  DescribeReplicationGroupsCommand,
  ElastiCacheClient,
} from "@aws-sdk/client-elasticache";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  CACHE_NODE_TYPE,
  DEFAULT_ENGINE,
  NODE_COUNT,
} from "../../core/src/services/elasticache/constants.ts";
import { consoleApi, consoleConfig, uniqueName, viaConsole, waitFor } from "./helpers.ts";

const AVAILABLE = "available";
const group = uniqueName("cache");
let elastiCache: ElastiCacheClient;

const groupIds = async () =>
  ((await elastiCache.send(new DescribeReplicationGroupsCommand({}))).ReplicationGroups ?? []).map(
    (item) => item.ReplicationGroupId,
  );

beforeAll(async () => {
  elastiCache = new ElastiCacheClient(viaConsole((await consoleConfig()).region));
});

afterAll(async () => {
  await elastiCache
    .send(new DeleteReplicationGroupCommand({ ReplicationGroupId: group }))
    .catch(() => undefined);
});

describe("replication group", () => {
  it("creates one as the console does, reachable from the Redis browser", async () => {
    await elastiCache.send(
      new CreateReplicationGroupCommand({
        ReplicationGroupId: group,
        ReplicationGroupDescription: group,
        Engine: DEFAULT_ENGINE,
        CacheNodeType: CACHE_NODE_TYPE,
        NumCacheClusters: NODE_COUNT,
        AutomaticFailoverEnabled: false,
      }),
    );

    const created = await waitFor("replication group to be available", async () => {
      const { ReplicationGroups } = await elastiCache.send(
        new DescribeReplicationGroupsCommand({ ReplicationGroupId: group }),
      );
      return ReplicationGroups?.[0]?.Status === AVAILABLE ? ReplicationGroups[0] : undefined;
    });
    expect(created.NodeGroups?.[0]?.PrimaryEndpoint?.Address).toMatch(/\S/);

    const info = await waitFor("Redis to answer through the console", async () => {
      const response = await consoleApi("GET", `/api/redis/${group}/info`);
      return response.status === 200 ? response.body : undefined;
    });
    expect(info.engine).toBe(DEFAULT_ENGINE);
  });

  it("lists its node as a member of the group", async () => {
    const { CacheClusters = [] } = await elastiCache.send(new DescribeCacheClustersCommand({}));
    expect(CacheClusters.filter((node) => node.ReplicationGroupId === group)).toHaveLength(
      NODE_COUNT,
    );
  });

  it("deletes the group", async () => {
    await elastiCache.send(new DeleteReplicationGroupCommand({ ReplicationGroupId: group }));
    await waitFor("replication group to be gone", async () =>
      (await groupIds()).includes(group) ? undefined : true,
    );
    expect(await groupIds()).not.toContain(group);
  });
});
