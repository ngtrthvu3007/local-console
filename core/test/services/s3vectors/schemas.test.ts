import { describe, expect, it } from "vitest";
import {
  createIndexSchema,
  createVectorBucketSchema,
  similarCountSchema,
} from "#services/s3vectors/schemas.ts";

const bucketError = (name: string) =>
  createVectorBucketSchema.safeParse({ name }).error?.issues[0].message;

const form = {
  name: "products",
  dimension: "1024",
  distanceMetric: "cosine",
  nonFilterableKeys: [],
};
const indexIssues = (changes: object) =>
  createIndexSchema
    .safeParse({ ...form, ...changes })
    .error?.issues.map(({ path }) => path.join("."));

describe("createVectorBucketSchema", () => {
  it("checks the bucket name like AWS", () => {
    for (const name of ["abc", "my-app-vectors", "1a2", "a".repeat(63)])
      expect(bucketError(name), name).toBeUndefined();
    for (const name of ["", "ab", "a".repeat(64), "My-app", "-app", "app-", "my.app", "my_app"])
      expect(bucketError(name), name).toBeTruthy();
  });
});

describe("createIndexSchema", () => {
  it("also allows periods in an index name", () => {
    expect(indexIssues({ name: "kb.v1" })).toBeUndefined();
    expect(indexIssues({ name: ".kb" })).toEqual(["name"]);
  });

  it("takes a dimension from 1 to 4096 and returns a number", () => {
    expect(createIndexSchema.parse(form).dimension).toBe(1024);
    for (const dimension of ["1", "4096"]) expect(indexIssues({ dimension })).toBeUndefined();
    for (const dimension of ["", "0", "4097", "1.5"])
      expect(indexIssues({ dimension }), dimension).toEqual(["dimension"]);
  });

  it("points at the row of a bad non-filterable key", () => {
    const keysIssues = (nonFilterableKeys: string[]) => indexIssues({ nonFilterableKeys });

    expect(keysIssues(["text", ""])).toEqual(["nonFilterableKeys.1"]);
    expect(keysIssues(["text", "text"])).toEqual(["nonFilterableKeys.1"]);
    expect(keysIssues(["k".repeat(64)])).toEqual(["nonFilterableKeys.0"]);
    expect(keysIssues(Array.from({ length: 11 }, (_, index) => `k${index}`))).toEqual([
      "nonFilterableKeys",
    ]);
  });
});

describe("similarCountSchema", () => {
  it("takes 1 to 100 similar results", () => {
    for (const count of ["1", "100"])
      expect(similarCountSchema.safeParse(count).success).toBe(true);
    for (const count of ["", "0", "101"])
      expect(similarCountSchema.safeParse(count).success, count).toBe(false);
  });
});
