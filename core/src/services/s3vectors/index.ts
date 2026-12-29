export * from "./constants.ts";
export * from "./paths.ts";
export * from "./schemas.ts";
export * from "./service.ts";

export type { Index, IndexSummary, VectorBucketSummary } from "@aws-sdk/client-s3vectors";

export type { IndexRef } from "./operations/indexes.ts";

export type { SimilarVector, VectorMetadata, VectorRow } from "./operations/vectors.ts";
