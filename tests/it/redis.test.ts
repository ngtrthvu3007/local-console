import {
  CreateCacheClusterCommand,
  DeleteCacheClusterCommand,
  ElastiCacheClient,
} from "@aws-sdk/client-elasticache";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { consoleApi, consoleConfig, uniqueName, viaConsole, waitFor } from "./helpers.ts";

// Real cluster started by Floci (Redis/Valkey container); the console talks to it via /api/redis
const cluster = uniqueName("redis");
const api = `/api/redis/${cluster}`;
let elastiCache: ElastiCacheClient;

beforeAll(async () => {
  elastiCache = new ElastiCacheClient(viaConsole((await consoleConfig()).region));
  await elastiCache.send(
    new CreateCacheClusterCommand({
      CacheClusterId: cluster,
      Engine: "redis",
      CacheNodeType: "cache.t3.micro",
      NumCacheNodes: 1,
    }),
  );
  // The console returns 409 ClusterNotReady until the cluster has an endpoint and Redis accepts commands
  await waitFor("Redis cluster to answer through the console", async () => {
    const info = await consoleApi("GET", `${api}/info`);
    return info.status === 200 ? info.body : undefined;
  });
});

afterAll(async () => {
  await elastiCache.send(new DeleteCacheClusterCommand({ CacheClusterId: cluster }));
});

describe("Redis through /api/redis", () => {
  it("reports the server it talks to", async () => {
    const { body } = await consoleApi("GET", `${api}/info`);
    expect(["redis", "valkey"]).toContain(body.engine);
    expect(body.version).toMatch(/^\d+\./);
  });

  it("creates a string with a TTL and reads it back", async () => {
    const created = await consoleApi("POST", `${api}/keys`, {
      body: { name: "session:1", type: "string", value: "hello", ttl: 600 },
    });
    expect(created).toEqual({ status: 201, body: { name: "session:1" } });
    const { body } = await consoleApi("GET", `${api}/key?name=session:1`);
    expect(body).toMatchObject({ kind: "string", value: "hello", length: 5 });
    expect(body.ttl).toBeGreaterThan(590);
  });

  it("refuses to create a key that already exists", async () => {
    const { status, body } = await consoleApi("POST", `${api}/keys`, {
      body: { name: "session:1", type: "string", value: "again", ttl: null },
    });
    expect(status).toBe(409);
    expect(body.code).toBe("AlreadyExists");
  });

  it("edits a hash field by field", async () => {
    await consoleApi("POST", `${api}/keys`, {
      body: { name: "user:1", type: "hash", field: "name", value: "Vu", ttl: null },
    });
    await consoleApi("PATCH", `${api}/key?name=user:1`, {
      body: { operation: "addField", field: "role", value: "dev" },
    });
    const { body } = await consoleApi("GET", `${api}/key?name=user:1`);
    expect(body.kind).toBe("hash");
    expect(body.items).toEqual(
      expect.arrayContaining([
        { field: "name", value: "Vu" },
        { field: "role", value: "dev" },
      ]),
    );
  });

  it("keeps sorted set scores as Redis text", async () => {
    await consoleApi("POST", `${api}/keys`, {
      body: { name: "board", type: "zset", value: "alice", score: 10, ttl: null },
    });
    await consoleApi("PATCH", `${api}/key?name=board`, {
      body: { operation: "addScoredMember", member: "bob", score: 2.5 },
    });
    const { body } = await consoleApi("GET", `${api}/key?name=board`);
    expect(body.items).toEqual([
      { member: "bob", score: "2.5" },
      { member: "alice", score: "10" },
    ]);
  });

  it("refuses to set the score of a missing member, without adding it", async () => {
    const { status, body } = await consoleApi("PATCH", `${api}/key?name=board`, {
      body: { operation: "setScore", member: "carol", score: 1 },
    });
    expect(status).toBe(404);
    expect(body).toMatchObject({ code: "MemberNotFound", message: "Member carol not found." });
    const board = await consoleApi("GET", `${api}/key?name=board`);
    expect(board.body.length).toBe(2);
  });

  it("refuses to edit a missing key, without creating it", async () => {
    const { status, body } = await consoleApi("PATCH", `${api}/key?name=ghost`, {
      body: { operation: "setField", field: "a", value: "1" },
    });
    expect(status).toBe(404);
    expect(body).toMatchObject({ code: "KeyNotFound", message: "Key ghost not found." });
    expect((await consoleApi("GET", `${api}/key?name=ghost`)).status).toBe(404);
  });

  it("answers 409 WrongType when an edit does not match the key type", async () => {
    const { status, body } = await consoleApi("PATCH", `${api}/key?name=session:1`, {
      body: { operation: "addMembers", members: ["x"] },
    });
    expect(status).toBe(409);
    expect(body.code).toBe("WrongType");
  });

  it("lists keys by pattern and type, then deletes them", async () => {
    const hashes = await consoleApi("GET", `${api}/keys?pattern=user:*&type=hash`);
    expect(hashes.body.keys.map((key: { name: string }) => key.name)).toEqual(["user:1"]);
    const deleted = await consoleApi("POST", `${api}/keys/delete`, {
      body: { names: ["session:1", "user:1", "board"] },
    });
    expect(deleted.body).toEqual({ deleted: 3 });
  });

  it("answers 404 ClusterNotFound for an unknown cluster", async () => {
    const missing = uniqueName("missing");
    const { status, body } = await consoleApi("GET", `/api/redis/${missing}/keys`);
    expect(status).toBe(404);
    expect(body).toMatchObject({
      code: "ClusterNotFound",
      message: `Cluster ${missing} not found.`,
    });
  });

  it("validates the request body", async () => {
    // A hash needs a field: zod rejects it before it reaches Redis
    const { status, body } = await consoleApi("POST", `${api}/keys`, {
      body: { name: "bad", type: "hash", value: "x", ttl: null },
    });
    expect(status).toBe(400);
    expect(body.code).toBe("ValidationError");
  });
});
