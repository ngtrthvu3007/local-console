import { describe, expect, it } from "vitest";
import { fakeS3Vectors } from "./fakeS3Vectors.ts";

const REF = { bucket: "demo", index: "products" };
const AWS_REF = { vectorBucketName: "demo", indexName: "products" };

const fakeIndex = (found: { key: string; distance: number }[]) =>
  fakeS3Vectors({
    GetVectorsCommand: ({ keys }) => ({
      vectors: (keys as string[])
        .filter((key) => key !== "gone")
        .map((key) => ({ key, data: { float32: [0.1, 0.2] }, metadata: { page: 1 } })),
    }),
    QueryVectorsCommand: () => ({ vectors: found }),
  });

const keysOf = (vectors: { key: string }[] | null) => vectors?.map(({ key }) => key);

describe("listVectors", () => {
  it("lists metadata without the numbers, page by page", async () => {
    const { service, inputsOf } = fakeS3Vectors({
      ListVectorsCommand: () => ({
        vectors: [{ key: "a", metadata: { page: 1 } }],
        nextToken: "next",
      }),
    });

    expect(await service.listVectors(REF, { nextToken: "t" })).toEqual({
      vectors: [{ key: "a", metadata: { page: 1 } }],
      nextToken: "next",
    });
    expect(inputsOf("ListVectorsCommand")).toEqual([
      { ...AWS_REF, maxResults: 50, nextToken: "t", returnMetadata: true },
    ]);
  });
});

describe("getVector", () => {
  it("reads the numbers and metadata, or null when the vector is gone", async () => {
    const { service } = fakeIndex([]);

    expect(await service.getVector(REF, "a")).toEqual({
      key: "a",
      values: [0.1, 0.2],
      metadata: { page: 1 },
    });
    expect(await service.getVector(REF, "gone")).toBeNull();
  });
});

describe("findSimilar", () => {
  it("asks for one more result and leaves out the vector itself", async () => {
    const { service, inputsOf } = fakeIndex([
      { key: "a", distance: 0 },
      { key: "twin", distance: 0 },
      { key: "far", distance: 2 },
    ]);

    expect(await service.findSimilar(REF, "a", 2)).toEqual([
      { key: "twin", distance: 0 },
      { key: "far", distance: 2 },
    ]);
    expect(inputsOf("QueryVectorsCommand")).toMatchObject([
      {
        ...AWS_REF,
        topK: 3,
        queryVector: { float32: [0.1, 0.2] },
        returnDistance: true,
        returnMetadata: true,
      },
    ]);
  });

  it("never returns more than asked when ties push the vector itself out", async () => {
    const { service } = fakeIndex(["x", "y", "z"].map((key) => ({ key, distance: 1 })));

    expect(keysOf(await service.findSimilar(REF, "a", 2))).toEqual(["x", "y"]);
  });

  it("reads every page of results", async () => {
    const { service } = fakeS3Vectors({
      GetVectorsCommand: () => ({ vectors: [{ key: "a", data: { float32: [0.1, 0.2] } }] }),
      QueryVectorsCommand: ({ nextToken }) =>
        nextToken ? { vectors: [{ key: "y" }] } : { vectors: [{ key: "x" }], nextToken: "next" },
    });

    expect(keysOf(await service.findSimilar(REF, "a", 2))).toEqual(["x", "y"]);
  });

  it("returns null when the vector is gone", async () => {
    const { service, inputsOf } = fakeIndex([]);

    expect(await service.findSimilar(REF, "gone", 5)).toBeNull();
    expect(inputsOf("QueryVectorsCommand")).toEqual([]);
  });
});
