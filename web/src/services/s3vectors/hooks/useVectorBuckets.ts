import { useQuery } from "@tanstack/react-query";
import { useInvalidatingMutation } from "@shared/hooks";
import { S3VECTORS_QUERY_ROOT, useS3VectorsService } from "./useS3VectorsService.ts";

const bucketsQueryKey = [S3VECTORS_QUERY_ROOT, "buckets"];

export function useVectorBuckets() {
  const s3vectors = useS3VectorsService();

  return useQuery({ queryKey: bucketsQueryKey, queryFn: s3vectors.listBuckets });
}

export function useVectorBucket(bucket: string) {
  const s3vectors = useS3VectorsService();

  return useQuery({
    queryKey: [S3VECTORS_QUERY_ROOT, "bucket", bucket],
    queryFn: () => s3vectors.getBucket(bucket),
    retry: false,
  });
}

export function useCreateVectorBucket() {
  const s3vectors = useS3VectorsService();

  return useInvalidatingMutation(s3vectors.createBucket, [S3VECTORS_QUERY_ROOT]);
}

// Only the list: refetching the details turns the page "not found" and unmounts the dialog before it navigates back
export function useDeleteVectorBuckets() {
  const s3vectors = useS3VectorsService();

  return useInvalidatingMutation(s3vectors.deleteBucketsWithIndexes, bucketsQueryKey);
}
