import { fillPath, servicePath } from "#shared/utils/paths.ts";

export const S3VECTORS_SERVICE_ID = "s3vectors";

export const INDEX_TABS = { vectors: "vectors", connect: "connect" } as const;

export const SEARCH_PARAMS = { vector: "vector" } as const;

export const S3VECTORS_ROUTE_PATTERNS = {
  buckets: "buckets",
  createBucket: "buckets/create",
  bucket: "buckets/:bucket",
  createIndex: "buckets/:bucket/indexes/create",
  index: "buckets/:bucket/indexes/:index",
} as const;

const fullPath = servicePath(S3VECTORS_SERVICE_ID);

export const s3vectorsRoutes = {
  buckets: fullPath(S3VECTORS_ROUTE_PATTERNS.buckets),
  createBucket: fullPath(S3VECTORS_ROUTE_PATTERNS.createBucket),
  bucket: (bucket: string) => fillPath(fullPath(S3VECTORS_ROUTE_PATTERNS.bucket), { bucket }),
  createIndex: (bucket: string) =>
    fillPath(fullPath(S3VECTORS_ROUTE_PATTERNS.createIndex), { bucket }),
  index: (bucket: string, index: string) =>
    fillPath(fullPath(S3VECTORS_ROUTE_PATTERNS.index), { bucket, index }),
};
