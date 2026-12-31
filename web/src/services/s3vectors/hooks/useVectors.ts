import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { IndexRef } from "@localconsole/core/s3vectors";
import { useInvalidatingMutation } from "@shared/hooks";
import { S3VECTORS_QUERY_ROOT, useS3VectorsService } from "./useS3VectorsService.ts";

const vectorsQueryKey = (ref: IndexRef) => [S3VECTORS_QUERY_ROOT, "vectors", ref];

export function useVectorPages(ref: IndexRef) {
  const s3vectors = useS3VectorsService();

  return useInfiniteQuery({
    queryKey: [...vectorsQueryKey(ref), "list"],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => s3vectors.listVectors(ref, { nextToken: pageParam }),
    getNextPageParam: (lastPage) => lastPage.nextToken,
  });
}

// The list and the open vector, so they never disagree
export function useRefreshVectors(ref: IndexRef) {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: vectorsQueryKey(ref) });
}

export function useVector(ref: IndexRef, key: string) {
  const s3vectors = useS3VectorsService();

  return useQuery({
    queryKey: [...vectorsQueryKey(ref), "one", key],
    queryFn: () => s3vectors.getVector(ref, key),
  });
}

export function useSimilarVectors(ref: IndexRef, key: string, count: number) {
  const s3vectors = useS3VectorsService();

  return useQuery({
    queryKey: [...vectorsQueryKey(ref), "similar", key, count],
    queryFn: () => s3vectors.findSimilar(ref, key, count),
    placeholderData: keepPreviousData,
    retry: false,
  });
}

export function useDeleteVectors(ref: IndexRef) {
  const s3vectors = useS3VectorsService();

  return useInvalidatingMutation(
    (keys: readonly string[]) => s3vectors.deleteVectors(ref, keys),
    vectorsQueryKey(ref),
  );
}
