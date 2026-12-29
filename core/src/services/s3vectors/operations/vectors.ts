import {
  GetVectorsCommand,
  ListVectorsCommand,
  paginateQueryVectors,
  type GetOutputVector,
  type S3VectorsClient,
} from "@aws-sdk/client-s3vectors";
import { collectPages } from "#shared/aws/pagination.ts";
import { VECTORS_PAGE_SIZE } from "#services/s3vectors/constants.ts";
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
