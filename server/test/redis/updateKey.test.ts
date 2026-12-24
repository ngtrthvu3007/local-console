import type { Redis } from "ioredis";
import { describe, expect, it } from "vitest";
import { keyUpdateSchema, type KeyUpdate } from "../../src/routes/redis/contract.ts";
import { updateKey } from "../../src/routes/redis/client.ts";

const FIELDS: Record<string, string> = { a: "1", b: "2" };

function fakeRedis(type: string) {
  const written: unknown[][] = [];
  const write =
    (name: string) =>
    async (...args: unknown[]) => {
      written.push([name, ...args]);
      return 1;
    };
  const redis = {
    exists: async () => 1,
    type: async () => type,
    hmget: async (_key: string, ...fields: string[]) =>
      fields.map((field) => FIELDS[field] ?? null),
    smismember: async (_key: string, ...members: string[]) =>
      members.map((member) => (member in FIELDS ? 1 : 0)),
    zmscore: async (_key: string, ...members: string[]) =>
      members.map((member) => FIELDS[member] ?? null),
    llen: async () => 2,
    set: write("set"),
    hdel: write("hdel"),
    srem: write("srem"),
    zrem: write("zrem"),
  };
  const transaction = { lset: write("lset"), lrem: write("lrem"), exec: async () => [] };
  return { redis: { ...redis, multi: () => transaction } as unknown as Redis, written };
}

describe("updateKey", () => {
  it.each(["hash", "list", "set", "zset"])("never replaces a %s with a string", async (type) => {
    const { redis, written } = fakeRedis(type);

    await expect(updateKey(redis, "cart", { operation: "setString", value: "x" })).rejects.toThrow(
      `Key cart is a ${type}, not a string.`,
    );
    expect(written).toEqual([]);
  });

  it("sets a string and keeps its expiry", async () => {
    const { redis, written } = fakeRedis("string");
    await updateKey(redis, "cart", { operation: "setString", value: "x" });
    expect(written).toEqual([["set", "cart", "x", "KEEPTTL"]]);
  });

  it.each<[KeyUpdate, string, string]>([
    [
      { operation: "deleteFields", fields: ["a", "nope"] },
      "Field nope not found. The others are deleted.",
      "hdel",
    ],
    [
      { operation: "deleteMembers", members: ["nope", "a"] },
      "Member nope not found. The others are deleted.",
      "srem",
    ],
    [{ operation: "deleteScoredMembers", members: ["x", "y"] }, "Member x, y not found.", "zrem"],
    [
      { operation: "deleteIndexes", indexes: [1, 2] },
      "Index 2 not found. The others are deleted.",
      "lset",
    ],
  ])("deletes what is there and names the rest: %j", async (update, message, command) => {
    const { redis, written } = fakeRedis("any");

    await expect(updateKey(redis, "cart", update)).rejects.toMatchObject({ message });
    expect(written.filter(([name]) => name === command)).toHaveLength(1);
  });

  it("names a list index that isn't there", async () => {
    const { redis } = fakeRedis("list");
    await expect(
      updateKey(redis, "cart", { operation: "setIndex", index: 2, value: "x" }),
    ).rejects.toMatchObject({ message: "Index 2 not found." });
  });

  it("takes a score back as the text Redis returned", () => {
    const update = { operation: "setScore", member: "a", score: "20" };
    expect(keyUpdateSchema.parse(update)).toMatchObject({ score: 20 });
    expect(keyUpdateSchema.safeParse({ ...update, score: "inf" }).success).toBe(false);
  });

  it.each<[KeyUpdate, unknown[]]>([
    [{ operation: "deleteFields", fields: ["a"] }, ["hdel", "cart", "a"]],
    [{ operation: "deleteMembers", members: ["a", "b"] }, ["srem", "cart", "a", "b"]],
    [{ operation: "deleteScoredMembers", members: ["b"] }, ["zrem", "cart", "b"]],
  ])("deletes the items that are there: %j", async (update, expected) => {
    const { redis, written } = fakeRedis("any");
    await updateKey(redis, "cart", update);
    expect(written).toEqual([expected]);
  });
});

describe("updateKey with binary elements", () => {
  const BINARY = "\uFFFD\uFFFD";

  it.each<KeyUpdate>([
    { operation: "setField", field: "f", value: BINARY },
    { operation: "setField", field: BINARY, value: "x" },
    { operation: "setIndex", index: 0, value: BINARY },
    { operation: "deleteMembers", members: ["a", BINARY] },
    { operation: "setScore", member: BINARY, score: 1 },
    { operation: "deleteFields", fields: [BINARY] },
    { operation: "deleteScoredMembers", members: [BINARY] },
  ])("refuses before writing: %j", async (update) => {
    const { redis, written } = fakeRedis("any");

    await expect(updateKey(redis, "cart", update)).rejects.toMatchObject({
      status: 400,
      code: "BinaryValue",
    });
    expect(written).toEqual([]);
  });
});
