import { expect, it } from "vitest";
import { s3vectorsRoutes } from "#services/s3vectors/paths.ts";

it("links to the pages of a bucket and an index", () => {
  expect(s3vectorsRoutes.bucket("demo")).toBe("/s3vectors/buckets/demo");
  expect(s3vectorsRoutes.createIndex("demo")).toBe("/s3vectors/buckets/demo/indexes/create");
  expect(s3vectorsRoutes.index("demo", "kb.v1")).toBe("/s3vectors/buckets/demo/indexes/kb.v1");
});
