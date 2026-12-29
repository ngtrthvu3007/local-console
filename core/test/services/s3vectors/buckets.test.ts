import { describe, expect, it } from "vitest";
import { createIndexSchema } from "#services/s3vectors/index.ts";
import { fakeS3Vectors } from "./fakeS3Vectors.ts";

const INDEXES: Record<string, string[]> = { a: ["a1", "a2"], b: ["b1"] };

const missing = () => {
  throw Object.assign(new Error("gone"), {
    name: "NotFoundException",
    $metadata: { httpStatusCode: 404 },
  });
};

describe("vector buckets", () => {
  it("deletes the indexes of each bucket, then the bucket, and keeps going after a failure", async () => {
    const { service, inputsOf } = fakeS3Vectors({
      ListIndexesCommand: ({ vectorBucketName }) => ({
        indexes: INDEXES[String(vectorBucketName)].map((indexName) => ({ indexName })),
      }),
      DeleteIndexCommand: ({ indexName }) => {
        if (indexName === "b1") throw new Error("busy");
      },
    });

    expect(await service.deleteBucketsWithIndexes(["b", "a"])).toEqual({
      count: 1,
      failures: ["b: busy"],
    });
    expect(inputsOf("DeleteIndexCommand")).toEqual([
      { vectorBucketName: "b", indexName: "b1" },
      { vectorBucketName: "a", indexName: "a1" },
      { vectorBucketName: "a", indexName: "a2" },
    ]);
    expect(inputsOf("DeleteVectorBucketCommand")).toEqual([{ vectorBucketName: "a" }]);
  });

  it("returns null for a bucket or index that doesn't exist", async () => {
    const { service } = fakeS3Vectors({
      GetVectorBucketCommand: missing,
      GetIndexCommand: missing,
    });

    expect(await service.getBucket("nope")).toBeNull();
    expect(await service.getIndex({ bucket: "nope", index: "nope" })).toBeNull();
  });

  it("lists the buckets of every page", async () => {
    const { service } = fakeS3Vectors({
      ListVectorBucketsCommand: ({ nextToken }) =>
        nextToken
          ? { vectorBuckets: [{ vectorBucketName: "b" }] }
          : { vectorBuckets: [{ vectorBucketName: "a" }], nextToken: "2" },
    });

    expect((await service.listBuckets()).map((bucket) => bucket.vectorBucketName)).toEqual([
      "a",
      "b",
    ]);
  });
});

describe("createIndex", () => {
  const newIndex = (nonFilterableKeys: string[]) =>
    createIndexSchema.parse({
      name: "products",
      dimension: "3",
      distanceMetric: "cosine",
      nonFilterableKeys,
    });

  it("sends the non-filterable keys only when there are some", async () => {
    const { service, inputsOf } = fakeS3Vectors({});
    await service.createIndex("demo", newIndex([]));
    await service.createIndex("demo", newIndex(["text"]));

    const index = {
      vectorBucketName: "demo",
      indexName: "products",
      dataType: "float32",
      dimension: 3,
      distanceMetric: "cosine",
    };
    expect(inputsOf("CreateIndexCommand")).toEqual([
      index,
      { ...index, metadataConfiguration: { nonFilterableMetadataKeys: ["text"] } },
    ]);
  });
});

describe("deleteIndexes", () => {
  it("deletes the indexes of one bucket and names the ones that failed", async () => {
    const { service, inputsOf } = fakeS3Vectors({
      DeleteIndexCommand: ({ indexName }) => {
        if (indexName === "a1") throw new Error("busy");
      },
    });

    expect(await service.deleteIndexes("a", INDEXES.a)).toEqual({
      count: 1,
      failures: ["a1: busy"],
    });
    expect(inputsOf("DeleteIndexCommand")).toEqual([
      { vectorBucketName: "a", indexName: "a1" },
      { vectorBucketName: "a", indexName: "a2" },
    ]);
  });
});
