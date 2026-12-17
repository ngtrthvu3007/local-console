import { describe, expect, it } from "vitest";
import {
  CREATE_CLUSTER_NOTE,
  DELETE_CLUSTERS_WARNING,
  RESET_PORT_NOTE,
  type Cluster,
} from "@localconsole/core/elasticache";
import { DEFAULT_GROUPS, MCP_MAX_TEXT_CHARS } from "../../src/mcp/constants.ts";
import { ELASTICACHE_TOOLS } from "../../src/mcp/tools/elasticache.ts";
import { HttpError } from "../../src/middleware/error.ts";
import { toolKit } from "./toolKit.ts";

const { tool, namesWith, messagesOf, run: kitRun } = toolKit(ELASTICACHE_TOOLS);

const ORDERS: Cluster = {
  id: "orders",
  kind: "replication-group",
  engine: "valkey",
  engineVersion: "8.0",
  status: "available",
  clusterMode: false,
  nodeType: "cache.t3.micro",
  arn: "arn:aws:elasticache:us-east-1:000000000000:replicationgroup:orders",
  createdAt: new Date("2026-12-15T00:00:00Z"),
  endpoint: { host: "localhost.floci.io", port: 6379 },
  readerEndpoint: { host: "localhost.floci.io", port: 6379 },
  nodes: [{ id: "orders-001", role: "primary", status: "available" }],
};
const SESSIONS: Cluster = {
  id: "sessions",
  kind: "cache-cluster",
  engine: "redis",
  status: "creating",
  clusterMode: false,
  nodes: [],
};

const SERVER_INFO = {
  engine: "valkey",
  version: "8.1.10",
  memoryUsedBytes: 1024,
  clients: 1,
  keys: 3,
  uptimeSeconds: 60,
};

/** Runs each call against the given Redis client, like createRedisConnector does after the address lookup. */
const connector = (client: object) => (_cluster: string, run: (redis: never) => Promise<unknown>) =>
  run(client as never);

function services(client: object = {}, sent: [string, unknown][] = []) {
  return {
    flociUrl: "http://floci:4566",
    elasticache: {
      listClusters: async () => [ORDERS, SESSIONS],
      createCluster: async (input: unknown) => {
        sent.push(["createCluster", input]);
        return { ReplicationGroup: { Status: "creating" } };
      },
      deleteClusters: async (clusters: Cluster[]) => {
        sent.push(["deleteClusters", clusters.map(({ id }) => id)]);
        return { count: clusters.length, failures: [] };
      },
    },
    redis: connector(client),
  };
}

const run = (name: string, input: unknown, context: object = services()) =>
  kitRun(name, input, context);

function hashClient(fields: [string, string][], sent: [string, unknown[]][] = []) {
  const flat = fields.flat();
  return {
    type: async () => "hash",
    ttl: async () => -1,
    exists: async () => (fields.length ? 1 : 0),
    hlen: async () => fields.length,
    hscan: async (...args: unknown[]) => {
      sent.push(["hscan", args]);
      return ["0", flat];
    },
    hmget: async (_key: string, ...names: string[]) =>
      names.map((name) => fields.find(([field]) => field === name)?.[1] ?? null),
    hdel: async (_key: string, ...names: string[]) => {
      fields.splice(0, fields.length, ...fields.filter(([field]) => !names.includes(field)));
    },
    expire: async () => (fields.length ? 1 : 0),
  };
}

describe("ElastiCache tools", () => {
  it("has the 8 tools of the spec, not on by default", () => {
    expect(ELASTICACHE_TOOLS.tools.map((item) => item.name)).toEqual([
      "elasticache_read_cluster",
      "elasticache_read_key",
      "elasticache_create_cluster",
      "elasticache_delete_cluster",
      "elasticache_create_key",
      "elasticache_update_key",
      "elasticache_delete_key",
      "elasticache_flush_database",
    ]);
    expect(DEFAULT_GROUPS).not.toContain(ELASTICACHE_TOOLS.id);
  });

  it("marks the read and destructive tools", () => {
    expect(namesWith("readOnlyHint")).toEqual(["elasticache_read_cluster", "elasticache_read_key"]);
    expect(namesWith("destructiveHint")).toEqual([
      "elasticache_delete_cluster",
      "elasticache_update_key",
      "elasticache_delete_key",
      "elasticache_flush_database",
    ]);
  });

  it("lists clusters without empty fields", async () => {
    const result = await run("elasticache_read_cluster", { method: "list" });
    expect(result.structuredContent?.items).toEqual([
      {
        cluster: "orders",
        engine: "valkey",
        engineVersion: "8.0",
        status: "available",
        clusterMode: false,
        nodeType: "cache.t3.micro",
        endpoint: "localhost.floci.io:6379",
        createdAt: "2026-12-15T00:00:00.000Z",
      },
      { cluster: "sessions", engine: "redis", status: "creating", clusterMode: false },
    ]);
    expect(result.structuredContent?.consoleUrl).toBe("/elasticache/clusters");
  });

  it("gets a cluster with how to connect and its server info", async () => {
    const result = await run(
      "elasticache_read_cluster",
      { method: "get", cluster: "orders" },
      { ...services(), redis: async () => SERVER_INFO },
    );
    expect(result.structuredContent).toMatchObject({
      cluster: "orders",
      arn: ORDERS.arn,
      nodes: [{ node: "orders-001", role: "primary", status: "available" }],
      connectionString: "redis://localhost.floci.io:6379",
      composeConnectionString: "redis://floci:6379",
      logGroup: "/aws/elasticache/cluster/orders/engine-log",
      serverInfo: SERVER_INFO,
      consoleUrl: "/elasticache/clusters/orders?tab=details",
    });
    expect(result.structuredContent?.readerEndpoint).toBeUndefined();
    expect(result.structuredContent?.warning).toBeUndefined();
  });

  it("still gets a cluster whose server can't answer, with a warning", async () => {
    const notReady = async () => {
      throw new HttpError(409, "ClusterNotReady", "Cluster sessions has no endpoint yet");
    };
    const result = await run(
      "elasticache_read_cluster",
      { method: "get", cluster: "sessions" },
      { ...services(), redis: notReady },
    );
    expect(result.isError).toBeUndefined();
    expect(result.structuredContent).toMatchObject({
      cluster: "sessions",
      warning: "Cluster sessions has no endpoint yet",
    });
    expect(result.structuredContent?.serverInfo).toBeUndefined();
  });

  it("names a missing cluster", async () => {
    const result = await run("elasticache_read_cluster", { method: "get", cluster: "nope" });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe("Cluster nope not found.");
    expect(messagesOf("elasticache_read_cluster", { method: "get" })).toEqual([
      'Enter cluster for method "get".',
    ]);
  });

  const scanningClient = (pages: [string, string[]][], scans: unknown[][] = []) => {
    const replies: [null, unknown][] = [];
    return {
      scan: async (...args: unknown[]) => {
        const page = pages[Math.min(scans.length, pages.length - 1)];
        scans.push(args);
        return page;
      },
      pipeline: () => {
        replies.length = 0;
        const pipe = {
          type: (name: string) => (
            replies.push([null, name.includes("\uFFFD") ? "none" : "string"]),
            pipe
          ),
          ttl: () => (replies.push([null, -1]), pipe),
          exec: async () => [...replies],
        };
        return pipe;
      },
    };
  };
  const listKeysOf = async (client: object, input: object = {}) =>
    (
      await run(
        "elasticache_read_key",
        { method: "list", cluster: "orders", ...input },
        services(client),
      )
    ).structuredContent;

  it("keeps scanning a big database until it finds the key", async () => {
    const empty: [string, string[]] = ["7", []];
    const pages: [string, string[]][] = [...Array(25).fill(empty), ["0", ["order:5"]]];

    expect(await listKeysOf(scanningClient(pages), { pattern: "order:5" })).toMatchObject({
      items: [{ key: "order:5" }],
    });
    expect(await listKeysOf(scanningClient([empty]), { pattern: "order:5" })).toMatchObject({
      items: [],
      truncated: true,
    });
  });

  it("says how many keys have a name that isn't text", async () => {
    const client = scanningClient([["0", ["user:1", "\uFFFD\uFFFD\u0000"]]]);
    const listed = await listKeysOf(client);

    expect(listed?.items).toMatchObject([{ key: "user:1" }]);
    expect(listed?.note).toContain("1 more key has a name that isn't text");
  });

  it("marks binary items instead of showing text that would destroy them", async () => {
    const binary = Buffer.from([0xff, 0xfe, 0x00, 0x80]).toString();
    const base = { ttl: async () => -1 };
    const get = async (client: object) =>
      (
        await run(
          "elasticache_read_key",
          { method: "get", cluster: "c", key: "k" },
          services({ ...base, ...client }),
        )
      ).structuredContent;

    const hash = await get({
      type: async () => "hash",
      hlen: async () => 2,
      hscan: async () => ["0", ["name", "Vu", "blob", binary]],
    });
    expect(hash?.items).toEqual([
      { field: "name", value: "Vu" },
      { field: "blob", binary: true },
    ]);
    expect(hash?.note).toContain("aren't text");

    const list = await get({
      type: async () => "list",
      llen: async () => 1,
      lrange: async () => [binary],
    });
    expect(list?.items).toEqual([{ index: 0, binary: true }]);

    const set = await get({
      type: async () => "set",
      scard: async () => 2,
      sscan: async () => ["0", ["a", binary]],
    });
    expect(set?.items).toEqual(["a", { binary: true }]);

    const zset = await get({
      type: async () => "zset",
      zcard: async () => 1,
      zrange: async () => [binary, "2.5"],
    });
    expect(zset?.items).toEqual([{ score: "2.5", binary: true }]);
  });

  it("lists keys by pattern, paged by offset", async () => {
    const scans: unknown[][] = [];
    const client = {
      scan: async (...args: unknown[]) => {
        scans.push(args);
        return ["42", ["user:1", "user:2", "user:3"]];
      },
      pipeline: () => {
        const replies: [null, unknown][] = [];
        const pipe = {
          type: () => (replies.push([null, "hash"]), pipe),
          ttl: () => (replies.push([null, replies.length === 1 ? 30 : -1]), pipe),
          exec: async () => replies,
        };
        return pipe;
      },
    };
    const result = await run(
      "elasticache_read_key",
      { method: "list", cluster: "orders", pattern: "user:*", limit: 2 },
      services(client),
    );
    expect(scans[0]).toEqual(["0", "MATCH", "user:*", "COUNT", 1000]);
    expect(result.structuredContent).toMatchObject({
      items: [
        { key: "user:1", type: "hash", ttl: 30 },
        { key: "user:2", type: "hash" },
      ],
      nextToken: "2",
    });
    expect(result.structuredContent).not.toHaveProperty("truncated");
    expect(
      messagesOf("elasticache_read_key", { method: "get", cluster: "c", key: "k", pattern: "a*" }),
    ).toEqual(["Set method to list to use pattern."]);
    expect(
      messagesOf("elasticache_read_key", { method: "list", cluster: "c", type: "stream" }),
    ).toHaveLength(1);
  });

  it("gets a hash a page at a time, limit as the scan count", async () => {
    const sent: [string, unknown[]][] = [];
    const client = {
      ...hashClient([["name", "Vu"]], sent),
      hscan: async (...args: unknown[]) => {
        sent.push(["hscan", args]);
        return ["17", ["name", "Vu"]];
      },
    };
    const result = await run(
      "elasticache_read_key",
      { method: "get", cluster: "orders", key: "user:1", limit: 10, nextToken: "5" },
      services(client),
    );
    expect(sent).toEqual([["hscan", ["user:1", "5", "COUNT", 10]]]);
    expect(result.structuredContent).toEqual({
      key: "user:1",
      type: "hash",
      length: 1,
      items: [{ field: "name", value: "Vu" }],
      nextToken: "17",
      consoleUrl: "/elasticache/clusters/orders?key=user%3A1",
    });
    expect(
      messagesOf("elasticache_read_key", { method: "get", cluster: "c", key: "k", nextToken: "x" }),
    ).toEqual(["Use the nextToken of the previous page."]);
  });

  it("keeps an empty string value, and explains binary and unsupported keys", async () => {
    const stringClient = (value: Buffer, length = value.length) => ({
      type: async () => "string",
      ttl: async () => -1,
      strlen: async () => length,
      getBuffer: async () => value,
    });
    const get = (client: object) =>
      run("elasticache_read_key", { method: "get", cluster: "c", key: "k" }, services(client));

    expect((await get(stringClient(Buffer.from("")))).structuredContent).toMatchObject({
      value: "",
      length: 0,
    });
    const binary = (await get(stringClient(Buffer.from([0xff, 0xfe])))).structuredContent;
    expect(binary?.value).toBeUndefined();
    expect(binary?.note).toBe("Binary or large value (2 B) can't be edited here.");

    const stream = await get({ type: async () => "stream", ttl: async () => 60 });
    expect(stream.structuredContent).toMatchObject({
      key: "k",
      type: "stream",
      ttl: 60,
      note: "Viewing stream keys isn't supported. You can still set its TTL or delete it.",
    });
  });

  it("refuses a value too large for MCP instead of cutting it", async () => {
    const big = Buffer.from("x".repeat(MCP_MAX_TEXT_CHARS));
    const client = {
      type: async () => "string",
      ttl: async () => -1,
      strlen: async () => big.length,
      getBuffer: async () => big,
    };
    const result = await run(
      "elasticache_read_key",
      { method: "get", cluster: "c", key: "big" },
      services(client),
    );
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(
      "Key big is too large for MCP, use the console: /elasticache/clusters/c?key=big",
    );
  });

  it("creates a Valkey cluster by default", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "elasticache_create_cluster",
      { cluster: "cache" },
      services({}, sent),
    );
    expect(sent).toEqual([["createCluster", { name: "cache", engine: "valkey" }]]);
    expect(result.structuredContent).toMatchObject({ cluster: "cache", status: "creating" });
    expect(tool("elasticache_create_cluster").description).toContain(CREATE_CLUSTER_NOTE);
    expect(tool("elasticache_create_cluster").description).toContain(RESET_PORT_NOTE);
  });

  it("deletes the clusters it finds and names the missing ones", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "elasticache_delete_cluster",
      { clusters: ["orders", "nope"] },
      services({}, sent),
    );
    expect(sent).toEqual([["deleteClusters", ["orders"]]]);
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      count: 1,
      failures: ["nope: Cluster nope not found."],
    });
    expect(tool("elasticache_delete_cluster").description).toContain(DELETE_CLUSTERS_WARNING);
  });

  it("creates a key without expiry by default, and checks the form rules", async () => {
    const commands: unknown[][] = [];
    const transaction = {
      set: (...args: unknown[]) => commands.push(["set", ...args]),
      expire: (...args: unknown[]) => commands.push(["expire", ...args]),
      exec: async () => [],
    };
    const client = { exists: async () => 0, multi: () => transaction };
    const result = await run(
      "elasticache_create_key",
      { cluster: "c", key: "greeting", type: "string", value: "hi" },
      services(client),
    );
    expect(commands).toEqual([["set", "greeting", "hi"]]);
    expect(result.structuredContent).toMatchObject({ key: "greeting" });
    expect(
      messagesOf("elasticache_create_key", { cluster: "c", key: "h", type: "hash", value: "v" }),
    ).toEqual(["A hash needs a field"]);
  });

  it("needs a change or a ttl, and sets only the ttl when that is all it gets", async () => {
    expect(messagesOf("elasticache_update_key", { cluster: "c", key: "k" })).toEqual([
      "Send change, ttl or both.",
    ]);
    const sent: [string, unknown[]][] = [];
    const client = { ...hashClient([["a", "1"]], sent), hset: async () => sent.push(["hset", []]) };
    const result = await run(
      "elasticache_update_key",
      { cluster: "c", key: "k", ttl: 60 },
      services(client),
    );
    expect(sent).toEqual([]);
    expect(result.structuredContent).toMatchObject({ key: "k", ttl: 60 });
  });

  it("warns instead of failing when the change removed the key before its ttl", async () => {
    const result = await run(
      "elasticache_update_key",
      { cluster: "c", key: "k", change: { operation: "deleteFields", fields: ["a"] }, ttl: 60 },
      services(hashClient([["a", "1"]])),
    );
    expect(result.isError).toBeUndefined();
    expect(result.structuredContent).toMatchObject({
      key: "k",
      warning: "The change removed the key, so ttl was not set.",
    });
  });

  it("refuses to change a missing key", async () => {
    const result = await run(
      "elasticache_update_key",
      {
        cluster: "c",
        key: "ghost",
        change: { operation: "setField", field: "a", value: "1" },
        ttl: 60,
      },
      services(hashClient([])),
    );
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe("Key ghost not found. ttl was not set.");
  });

  it("names the keys that didn't exist and flushes the database", async () => {
    const client = { del: async (key: string) => (key === "a" ? 1 : 0), flushdb: async () => "OK" };
    const deleted = await run(
      "elasticache_delete_key",
      { cluster: "c", keys: ["a", "b"] },
      services(client),
    );
    expect(deleted.isError).toBe(true);
    expect(deleted.structuredContent).toMatchObject({ count: 1, failures: ["b: not found"] });
    expect(messagesOf("elasticache_delete_key", { cluster: "c", keys: [] })).toHaveLength(1);

    const flushed = await run("elasticache_flush_database", { cluster: "c" }, services(client));
    expect(flushed.structuredContent).toMatchObject({ flushed: true });
  });
});

describe("ElastiCache ttl", () => {
  const parse = (name: string, input: object) => tool(name).inputSchema.safeParse(input);

  it.each([60, "60"])("takes %j", (ttl) => {
    expect(parse("elasticache_update_key", { cluster: "c", key: "k", ttl }).data).toMatchObject({
      ttl: 60,
    });
    expect(
      parse("elasticache_create_key", { cluster: "c", key: "k", type: "string", value: "v", ttl })
        .data,
    ).toMatchObject({ ttl: 60 });
  });

  it("still takes null and refuses other text", () => {
    const update = { cluster: "c", key: "k" };
    expect(parse("elasticache_update_key", { ...update, ttl: null }).data).toMatchObject({
      ttl: null,
    });
    for (const ttl of ["soon", "0", -1, 1.5])
      expect(parse("elasticache_update_key", { ...update, ttl }).success, String(ttl)).toBe(false);
  });
});
