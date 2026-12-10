import { describe, expect, it } from "vitest";
import { CLUSTER_NAME_MAX_LENGTH, MEMCACHED_ENGINE } from "#services/elasticache/constants.ts";
import { createClusterSchema } from "#services/elasticache/schemas.ts";

const VALID = { name: "app-cache", engine: "valkey" };

const messages = (form: Partial<Record<keyof typeof VALID, string>>) =>
  createClusterSchema
    .safeParse({ ...VALID, ...form })
    .error?.issues.map((issue) => issue.message) ?? [];

describe("createClusterSchema", () => {
  it("accepts a valid form, trimmed", () => {
    expect(createClusterSchema.parse({ ...VALID, name: " app-cache " })).toEqual(VALID);
    expect(messages({ engine: "redis" })).toEqual([]);
    expect(messages({ name: "a".repeat(CLUSTER_NAME_MAX_LENGTH) })).toEqual([]);
  });

  it("applies the cluster name rules", () => {
    expect(messages({ name: " " })[0]).toBe("Enter a cluster name.");
    expect(messages({ name: "a".repeat(CLUSTER_NAME_MAX_LENGTH + 1) })).toEqual([
      `Must be at most ${CLUSTER_NAME_MAX_LENGTH} characters.`,
    ]);
    for (const name of ["App-cache", "1cache", "app_cache"]) {
      expect(messages({ name }), name).toEqual([
        "Start with a letter; use lowercase letters, numbers and hyphens.",
      ]);
    }
    expect(messages({ name: "app--cache" })).toEqual(["Can't contain two hyphens in a row."]);
    expect(messages({ name: "app-" })).toEqual(["Can't end with a hyphen."]);
  });

  it("offers Valkey and Redis OSS but not Memcached", () => {
    expect(messages({ engine: MEMCACHED_ENGINE })).toHaveLength(1);
  });
});
