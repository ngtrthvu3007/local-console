import { describe, expect, it, vi } from "vitest";
import { DEFAULT_GROUPS, MCP_MAX_TEXT_CHARS, MCP_PAGE_SIZE } from "../../src/mcp/constants.ts";
import { S3VECTORS_TOOLS } from "../../src/mcp/tools/s3vectors.ts";
import { dataOf, errorTextOf, failsWith, toolKit } from "./toolKit.ts";

const { namesWith, messagesOf, run } = toolKit(S3VECTORS_TOOLS);

const REF = { bucket: "demo", index: "products" };
const BUCKET_ARN = "arn:aws:s3vectors:us-east-1:000000000000:bucket/demo";
const INDEX_ARN = `${BUCKET_ARN}/index/products`;
const VECTOR = { key: "a", metadata: { category: "shoes" }, values: [0.125, 0.25] };
const NUMBER_OF_VECTOR = "0.125";
const LONG_TEXT = "x".repeat(5_000);
// Keys and JSON around the metadata of a full page
const PAGE_OVERHEAD_CHARS = 10_000;

const conflict = Object.assign(new Error("The bucket is not empty."), {
  name: "ConflictException",
});

const fakeS3Vectors = (overrides: object = {}) => ({
  listBuckets: async () => [{ vectorBucketName: "demo", vectorBucketArn: BUCKET_ARN }],
  getBucket: async (bucket: string) =>
    bucket === "demo" ? { vectorBucketName: "demo", vectorBucketArn: BUCKET_ARN } : null,
  listIndexes: async () => [{ indexName: "products", indexArn: INDEX_ARN }],
  getIndex: async ({ bucket, index }: typeof REF) =>
    bucket === "demo" && index === "products"
      ? {
          vectorBucketName: "demo",
          indexName: "products",
          indexArn: INDEX_ARN,
          dimension: 2,
          distanceMetric: "cosine",
          metadataConfiguration: { nonFilterableMetadataKeys: ["text"] },
        }
      : null,
  listVectors: async () => ({ vectors: [VECTOR], nextToken: "next" }),
  findSimilar: async () => [{ ...VECTOR, key: "b", distance: 0.5 }],
  createBucket: async () => ({}),
  createIndex: async () => ({}),
  deleteBucket: async () => ({}),
  deleteIndex: async () => ({}),
  ...overrides,
});

const call = (name: string, input: object, overrides: object = {}) =>
  run(name, input, { s3vectors: fakeS3Vectors(overrides) });

describe("S3 Vectors tools", () => {
  it("has the 7 tools of the spec, off by default", () => {
    expect(S3VECTORS_TOOLS.tools.map(({ name }) => name)).toEqual([
      "s3vectors_read_bucket",
      "s3vectors_read_index",
      "s3vectors_create_bucket",
      "s3vectors_create_index",
      "s3vectors_delete_vector",
      "s3vectors_delete_bucket",
      "s3vectors_delete_index",
    ]);
    expect(DEFAULT_GROUPS).not.toContain(S3VECTORS_TOOLS.id);
  });

  it("marks the read and destructive tools", () => {
    expect(namesWith("readOnlyHint")).toEqual(["s3vectors_read_bucket", "s3vectors_read_index"]);
    expect(namesWith("destructiveHint")).toEqual([
      "s3vectors_delete_vector",
      "s3vectors_delete_bucket",
      "s3vectors_delete_index",
    ]);
  });
});

describe("s3vectors_read_bucket", () => {
  it("lists buckets, and gets one with its indexes", async () => {
    expect(await dataOf(call("s3vectors_read_bucket", { method: "list" }))).toEqual({
      items: [{ bucket: "demo" }],
    });
    expect(await dataOf(call("s3vectors_read_bucket", { method: "get", bucket: "demo" }))).toEqual({
      bucket: "demo",
      arn: BUCKET_ARN,
      indexes: [{ index: "products" }],
    });
  });

  it("suggests a close name", async () => {
    await failsWith(
      call("s3vectors_read_bucket", { method: "get", bucket: "dem" }),
      "Vector bucket dem not found. Did you mean: demo?",
    );
  });
});

describe("s3vectors_read_index", () => {
  it("refuses inputs the method doesn't use", () => {
    const messages = (input: object) => messagesOf("s3vectors_read_index", { ...REF, ...input });

    expect(messages({ method: "similar" })).toEqual(['Enter key for method "similar".']);
    expect(messages({ method: "vectors", key: "a" })).toEqual([
      "Set method to similar to use key.",
    ]);
    expect(messages({ method: "get", limit: 5 })).toEqual(["Set method to vectors to use limit."]);
    expect(messages({ method: "similar", key: "a", count: 101 })).toEqual([
      "Enter a whole number from 1 to 100.",
    ]);
  });

  it("gets the settings of an index", async () => {
    expect(await dataOf(call("s3vectors_read_index", { ...REF, method: "get" }))).toEqual({
      ...REF,
      arn: INDEX_ARN,
      dimension: 2,
      distanceMetric: "cosine",
      nonFilterableKeys: ["text"],
    });
  });

  it("lists and compares vectors without their numbers", async () => {
    const vectors = await call("s3vectors_read_index", { ...REF, method: "vectors" });
    const similar = await call("s3vectors_read_index", { ...REF, method: "similar", key: "a" });

    expect(vectors.structuredContent).toMatchObject({
      items: [{ key: "a", metadata: { category: "shoes" } }],
      nextToken: "next",
    });
    expect(similar.structuredContent).toMatchObject({
      items: [{ key: "b", distance: 0.5, metadata: { category: "shoes" } }],
    });
    for (const { content } of [vectors, similar])
      expect(content[0].text).not.toContain(NUMBER_OF_VECTOR);
  });

  it("passes the page, the key and the count on", async () => {
    const listVectors = vi.fn(async () => ({ vectors: [] }));
    const findSimilar = vi.fn(async () => []);
    const read = (input: object) =>
      call("s3vectors_read_index", { ...REF, ...input }, { listVectors, findSimilar });

    await read({ method: "vectors", limit: 2, nextToken: "t" });
    await read({ method: "similar", key: "a" });
    await read({ method: "similar", key: "a", count: 7 });

    expect(listVectors).toHaveBeenCalledWith(REF, { limit: 2, nextToken: "t" });
    expect(findSimilar.mock.calls).toEqual([
      [REF, "a", 5],
      [REF, "a", 7],
    ]);
  });

  it("cuts long metadata and says so", async () => {
    const page = Array.from({ length: MCP_PAGE_SIZE }, (_, index) => ({
      key: `chunk-${index}`,
      metadata: { text: LONG_TEXT },
    }));
    const listVectors = async () => ({ vectors: page });
    const { content, structuredContent } = await call(
      "s3vectors_read_index",
      { ...REF, method: "vectors" },
      { listVectors },
    );

    expect(structuredContent?.items[0].truncated).toBe(true);
    expect(content[0].text.length).toBeLessThan(MCP_MAX_TEXT_CHARS + PAGE_OVERHEAD_CHARS);
  });

  it("counts the escaping of quotes and backslashes in the limit", async () => {
    for (const character of ['"', "\\"]) {
      const page = Array.from({ length: MCP_PAGE_SIZE }, (_, index) => ({
        key: `chunk-${index}`,
        metadata: { text: character.repeat(LONG_TEXT.length) },
      }));
      const { content, structuredContent } = await call(
        "s3vectors_read_index",
        { ...REF, method: "vectors" },
        { listVectors: async () => ({ vectors: page }) },
      );

      expect(structuredContent?.items[0].truncated).toBe(true);
      expect(content[0].text.length).toBeLessThan(MCP_MAX_TEXT_CHARS + PAGE_OVERHEAD_CHARS);
    }
  });

  it("says where to find the keys when the vector is missing", async () => {
    await failsWith(
      call(
        "s3vectors_read_index",
        { ...REF, method: "similar", key: "gone" },
        { findSimilar: async () => null },
      ),
      "Vector gone not found in index products; read the index with method vectors to see its keys.",
    );
  });

  it("keeps the same metadata whole when few vectors come back", async () => {
    const listVectors = async () => ({ vectors: [{ key: "a", metadata: { text: LONG_TEXT } }] });
    const { items } = await dataOf(
      call("s3vectors_read_index", { ...REF, method: "vectors", limit: 1 }, { listVectors }),
    );

    expect(items).toEqual([{ key: "a", metadata: { text: LONG_TEXT } }]);
  });

  it("says whether the bucket or the index is missing", async () => {
    await failsWith(
      call("s3vectors_read_index", { method: "get", bucket: "dem", index: "products" }),
      "Vector bucket dem not found.",
    );
    await failsWith(
      call("s3vectors_read_index", { method: "vectors", bucket: "demo", index: "product" }),
      "Vector index product not found. Did you mean: products?",
    );
  });
});

describe("s3vectors_delete_vector", () => {
  it("deletes by key, and names the ones that aren't there", async () => {
    const outcome = { count: 1, failures: ["gone: Vector not found."] };
    const deleteVectors = vi.fn(async () => outcome);
    const input = { ...REF, keys: ["a", "gone"] };
    const result = await call("s3vectors_delete_vector", input, { deleteVectors });
    expect(deleteVectors.mock.calls).toEqual([[REF, input.keys]]);
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject(outcome);
  });

  it("takes 1 to 500 keys", () => {
    const messages = (count: number) =>
      messagesOf("s3vectors_delete_vector", { ...REF, keys: Array(count).fill("a") });
    expect(messages(0)).toHaveLength(1);
    expect(messages(500)).toBeUndefined();
    expect(messages(501)).toHaveLength(1);
  });

  it("deletes nothing when the index is missing", async () => {
    const deleteVectors = vi.fn();
    const input = { ...REF, index: "missing", keys: ["a"] };
    const result = await call("s3vectors_delete_vector", input, { deleteVectors });
    expect(result.isError).toBe(true);
    expect(deleteVectors).not.toHaveBeenCalled();
  });
});

describe("creating and deleting", () => {
  it("needs a dimension, and fills in the other defaults", async () => {
    expect(messagesOf("s3vectors_create_index", REF)).toHaveLength(1);

    const created: unknown[] = [];
    const createIndex = async (...args: unknown[]) => created.push(args);
    await dataOf(call("s3vectors_create_index", { ...REF, dimension: 1024 }, { createIndex }));

    expect(created).toEqual([
      [
        "demo",
        { name: "products", dimension: 1024, distanceMetric: "cosine", nonFilterableKeys: [] },
      ],
    ]);
  });

  it("refuses to delete a bucket that still has indexes and says how", async () => {
    const deleteBucket = async () => {
      throw conflict;
    };

    expect(
      await errorTextOf(call("s3vectors_delete_bucket", { bucket: "demo" }, { deleteBucket })),
    ).toContain("s3vectors_delete_index");
  });

  it("deletes an index", async () => {
    expect(await dataOf(call("s3vectors_delete_index", REF))).toEqual({ deleted: "products" });
  });
});
