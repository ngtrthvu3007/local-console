import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PutVectorsCommand, S3VectorsClient } from "@aws-sdk/client-s3vectors";
import {
  createIndexSchema,
  createS3VectorsService,
} from "../../core/src/services/s3vectors/index.ts";
import { consoleConfig, uniqueName, viaConsole } from "./helpers.ts";

const PATH_KEY = "docs/a b.md#1";
const VECTORS = [
  { key: PATH_KEY, values: [0.1, 0.2, 0.3], metadata: { source: "a.md", text: "hello" } },
  { key: "twin", values: [0.1, 0.2, 0.3], metadata: { source: "b.md" } },
  { key: "far", values: [-1, -2, -3], metadata: {} },
  { key: "zero", values: [0, 0, 0], metadata: {} },
];
const DIMENSION = 3;
const PAGE_LIMIT = 3;

const bucket = uniqueName("s3vectors");
const ref = { bucket, index: "products" };
let s3vectors: ReturnType<typeof createS3VectorsService>;

beforeAll(async () => {
  const client = new S3VectorsClient(viaConsole((await consoleConfig()).region));
  s3vectors = createS3VectorsService(client);

  await s3vectors.createBucket(bucket);
  await s3vectors.createIndex(
    bucket,
    createIndexSchema.parse({
      name: ref.index,
      dimension: String(DIMENSION),
      distanceMetric: "cosine",
      nonFilterableKeys: ["text"],
    }),
  );
  await client.send(
    new PutVectorsCommand({
      vectorBucketName: bucket,
      indexName: ref.index,
      vectors: VECTORS.map(({ key, values, metadata }) => ({
        key,
        data: { float32: values },
        metadata,
      })),
    }),
  );
});

afterAll(async () => {
  await s3vectors.deleteBucketsWithIndexes([bucket]);
});

const keysOf = (vectors: { key: string }[] | null) => vectors?.map(({ key }) => key) ?? [];

describe("buckets and indexes", () => {
  it("lists the bucket and reads the index settings back", async () => {
    const names = (await s3vectors.listBuckets()).map((found) => found.vectorBucketName);
    expect(names).toContain(bucket);
    expect(await s3vectors.getIndex(ref)).toMatchObject({
      indexName: ref.index,
      dimension: DIMENSION,
      distanceMetric: "cosine",
      metadataConfiguration: { nonFilterableMetadataKeys: ["text"] },
    });
  });

  it("answers null for a missing bucket or index", async () => {
    expect(await s3vectors.getBucket(uniqueName("s3vectors-missing"))).toBeNull();
    expect(await s3vectors.getIndex({ bucket, index: "missing" })).toBeNull();
  });

  it("rejects a duplicate bucket name", async () => {
    await expect(s3vectors.createBucket(bucket)).rejects.toMatchObject({
      name: "ConflictException",
    });
  });
});

describe("vectors", () => {
  it("lists every vector across pages, with metadata", async () => {
    const first = await s3vectors.listVectors(ref, { limit: PAGE_LIMIT });
    expect(first.vectors).toHaveLength(PAGE_LIMIT);
    const last = await s3vectors.listVectors(ref, {
      limit: PAGE_LIMIT,
      nextToken: first.nextToken,
    });
    expect(last.nextToken).toBeUndefined();

    const all = [...first.vectors, ...last.vectors];
    expect(keysOf(all).toSorted()).toEqual(keysOf(VECTORS).toSorted());
    expect(all.find(({ key }) => key === PATH_KEY)?.metadata).toEqual(VECTORS[0].metadata);
  });

  it("reads one vector whose key looks like a path", async () => {
    const vector = await s3vectors.getVector(ref, PATH_KEY);
    expect(vector?.metadata).toEqual(VECTORS[0].metadata);
    expect(vector?.values).toHaveLength(DIMENSION);
    expect(vector?.values[0]).toBeCloseTo(VECTORS[0].values[0]);
    expect(await s3vectors.getVector(ref, "missing")).toBeNull();
  });

  it("finds the closest vectors, without the vector itself", async () => {
    const similar = await s3vectors.findSimilar(ref, PATH_KEY, 2);
    expect(keysOf(similar)).toEqual(["twin", "zero"]);
    expect(similar?.[0].distance).toBeCloseTo(0);
  });

  it("answers null for a vector that is gone", async () => {
    expect(await s3vectors.findSimilar(ref, "missing", 2)).toBeNull();
  });

  it("leaves an all-zero vector out of its own results, though every distance ties", async () => {
    const keys = keysOf(await s3vectors.findSimilar(ref, "zero", 3));
    expect(keys.toSorted()).toEqual(["far", "twin", PATH_KEY].toSorted());
  });
});

// After the tests that read them: it deletes two of the shared vectors
it("deletes vectors by key, and names the ones that aren't there", async () => {
  expect(await s3vectors.deleteVectors(ref, [PATH_KEY, "missing", "zero"])).toEqual({
    count: 2,
    failures: ["missing: Vector not found."],
  });
  const { vectors } = await s3vectors.listVectors(ref);
  expect(keysOf(vectors).toSorted()).toEqual(["far", "twin"]);
});

// Last: it deletes the bucket the tests above share
it("refuses to delete a bucket with indexes, unless they are deleted first", async () => {
  await expect(s3vectors.deleteBucket(bucket)).rejects.toMatchObject({ name: "ConflictException" });
  expect(await s3vectors.deleteBucketsWithIndexes([bucket])).toEqual({ count: 1, failures: [] });
  expect(await s3vectors.getBucket(bucket)).toBeNull();
});
