import type { Redis } from "ioredis";
import { describe, expect, it } from "vitest";
import { readKey } from "../../src/routes/redis/client.ts";

const BINARY = "\uFFFD\uFFFD";

function fakeRedis(type: string, commands: object) {
  return { type: async () => type, ttl: async () => -1, ...commands } as unknown as Redis;
}

describe("readKey flags binary elements", () => {
  it("hash: field and value apart, only when true", async () => {
    const redis = fakeRedis("hash", {
      hlen: async () => 3,
      hscan: async () => ["0", ["a", "1", BINARY, "2", "c", BINARY]],
    });
    expect(await readKey(redis, "k", "0")).toMatchObject({
      items: [
        { field: "a", value: "1" },
        { field: BINARY, value: "2", binaryField: true },
        { field: "c", value: BINARY, binaryValue: true },
      ],
    });
    const { items } = (await readKey(redis, "k", "0")) as { items: object[] };
    expect(items[0]).not.toHaveProperty("binaryField");
    expect(items[0]).not.toHaveProperty("binaryValue");
  });

  it("list, set and zset", async () => {
    expect(
      await readKey(
        fakeRedis("list", { llen: async () => 2, lrange: async () => ["a", BINARY] }),
        "k",
        "0",
      ),
    ).toMatchObject({
      items: [
        { index: 0, value: "a" },
        { index: 1, value: BINARY, binary: true },
      ],
    });
    expect(
      await readKey(
        fakeRedis("set", { scard: async () => 2, sscan: async () => ["0", ["a", BINARY]] }),
        "k",
        "0",
      ),
    ).toMatchObject({ items: [{ member: "a" }, { member: BINARY, binary: true }] });
    const zset = await readKey(
      fakeRedis("zset", { zcard: async () => 2, zrange: async () => ["a", "1", BINARY, "2"] }),
      "k",
      "0",
    );
    expect(zset).toMatchObject({
      items: [
        { member: "a", score: "1" },
        { member: BINARY, score: "2", binary: true },
      ],
    });
    expect((zset as { items: object[] }).items[0]).not.toHaveProperty("binary");
  });
});
