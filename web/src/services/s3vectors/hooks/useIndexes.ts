import { useQuery } from "@tanstack/react-query";
import { useInvalidatingMutation } from "@shared/hooks";
import type { IndexRef, NewIndex } from "@localconsole/core/s3vectors";
import { S3VECTORS_QUERY_ROOT, useS3VectorsService } from "./useS3VectorsService.ts";

const indexesQueryKey = (bucket: string) => [S3VECTORS_QUERY_ROOT, "indexes", bucket];

export function useIndexes(bucket: string) {
  const s3vectors = useS3VectorsService();

  return useQuery({
    queryKey: indexesQueryKey(bucket),
    queryFn: () => s3vectors.listIndexes(bucket),
  });
}

export function useIndex(ref: IndexRef) {
  const s3vectors = useS3VectorsService();

  return useQuery({
    queryKey: [S3VECTORS_QUERY_ROOT, "index", ref],
    queryFn: () => s3vectors.getIndex(ref),
    retry: false,
  });
}

export function useCreateIndex(bucket: string) {
  const s3vectors = useS3VectorsService();

  return useInvalidatingMutation(
    (index: NewIndex) => s3vectors.createIndex(bucket, index),
    [S3VECTORS_QUERY_ROOT],
  );
}

// Only the list, for the same reason as useDeleteVectorBuckets
export function useDeleteIndexes(bucket: string) {
  const s3vectors = useS3VectorsService();

  return useInvalidatingMutation(
    (indexes: readonly string[]) => s3vectors.deleteIndexes(bucket, indexes),
    indexesQueryKey(bucket),
  );
}
