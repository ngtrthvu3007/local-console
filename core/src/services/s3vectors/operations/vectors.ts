import {
  DeleteVectorsCommand,
  GetVectorsCommand,
  ListVectorsCommand,
  paginateQueryVectors,
  type GetOutputVector,
  type S3VectorsClient,
} from "@aws-sdk/client-s3vectors";
import { chunks, collectPages } from "#shared/aws/pagination.ts";
import { GET_VECTORS_MAX_KEYS, VECTORS_PAGE_SIZE } from "#services/s3vectors/constants.ts";
import { awsIndexRef, type IndexRef } from "./indexes.ts";

export type VectorMetadata = GetOutputVector["metadata"];

export interface VectorRow {
  key: string;
  metadata?: VectorMetadata;
}

interface VectorDetails extends VectorRow {
  values: number[];
}

export interface SimilarVector extends VectorRow {
  distance?: number;
}

export async function listVectors(
  s3vectors: S3VectorsClient,
  ref: IndexRef,
  { limit = VECTORS_PAGE_SIZE, nextToken }: { limit?: number; nextToken?: string } = {},
) {
  const page = await s3vectors.send(
    new ListVectorsCommand({
      ...awsIndexRef(ref),
      maxResults: limit,
      nextToken,
      returnMetadata: true,
    }),
  );
  const vectors: VectorRow[] = (page.vectors ?? []).map(({ key = "", metadata }) => ({
    key,
    metadata,
  }));

  return { vectors, nextToken: page.nextToken };
}

// null = not found: GetVectors leaves a missing key out instead of failing
export async function getVector(
  s3vectors: S3VectorsClient,
  ref: IndexRef,
  key: string,
): Promise<VectorDetails | null> {
  const { vectors = [] } = await s3vectors.send(
    new GetVectorsCommand({
      ...awsIndexRef(ref),
      keys: [key],
      returnData: true,
      returnMetadata: true,
    }),
  );
  const vector = vectors[0];
  return vector ? { key, values: vector.data?.float32 ?? [], metadata: vector.metadata } : null;
}

// null = the vector to compare with is gone
export async function findSimilar(
  s3vectors: S3VectorsClient,
  ref: IndexRef,
  key: string,
  count: number,
): Promise<SimilarVector[] | null> {
  const vector = await getVector(s3vectors, ref, key);
  if (!vector) return null;

  const found = await collectPages(
    paginateQueryVectors(
      { client: s3vectors },
      {
        ...awsIndexRef(ref),
        topK: count + 1,
        queryVector: { float32: vector.values },
        returnDistance: true,
        returnMetadata: true,
      },
    ),
    (page) => page.vectors,
  );

  // By key, not position: ties (duplicates, an all-zero vector) can put others before it
  return found
    .filter((match) => match.key !== key)
    .slice(0, count)
    .map(({ key: matchKey = "", distance, metadata }) => ({ key: matchKey, distance, metadata }));
}

// DeleteVectors succeeds for a key that isn't there, so look the keys up first
export async function deleteVectors(
  s3vectors: S3VectorsClient,
  ref: IndexRef,
  keys: readonly string[],
) {
  const wanted = [...new Set(keys)];
  const pages = await Promise.all(
    chunks(wanted, GET_VECTORS_MAX_KEYS).map((batch) =>
      s3vectors.send(new GetVectorsCommand({ ...awsIndexRef(ref), keys: batch })),
    ),
  );
  const existing = new Set(pages.flatMap(({ vectors = [] }) => vectors.map(({ key }) => key)));
  const found = wanted.filter((key) => existing.has(key));
  const missing = wanted.filter((key) => !existing.has(key));

  if (found.length)
    await s3vectors.send(new DeleteVectorsCommand({ ...awsIndexRef(ref), keys: found }));

  return { count: found.length, failures: missing.map((key) => `${key}: Vector not found.`) };
}
