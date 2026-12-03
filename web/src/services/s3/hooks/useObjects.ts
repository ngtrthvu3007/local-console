import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useInvalidatingMutation } from "@shared/hooks/useInvalidatingMutation.ts";
import type { ObjectRow, TransferInput, VersionMarker } from "@localconsole/core/s3";
import { useS3Service } from "./useS3Service.ts";

// Prefix of every object query: invalidating it refreshes lists, versions and details
export const objectsQueryKey = (bucket: string) => ["s3", "objects", bucket];

const OBJECT_LISTS = { objects: "list", versions: "versions" } as const;
const objectListQueryKey = (bucket: string, list: string) => [...objectsQueryKey(bucket), list];

export function useObjects(bucket: string, prefix: string, search: string, enabled = true) {
  const s3 = useS3Service();

  return useInfiniteQuery({
    queryKey: [...objectListQueryKey(bucket, OBJECT_LISTS.objects), prefix + search],
    enabled,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => s3.listObjectRows({ bucket, prefix, search }, pageParam),
    getNextPageParam: (lastPage) => lastPage.nextToken,
  });
}

export function useObjectVersions(
  bucket: string,
  prefix: string,
  search: string,
  enabled: boolean,
) {
  const s3 = useS3Service();

  return useInfiniteQuery({
    queryKey: [...objectListQueryKey(bucket, OBJECT_LISTS.versions), prefix + search],
    enabled,
    initialPageParam: undefined as VersionMarker | undefined,
    queryFn: ({ pageParam }) => s3.listVersionRows({ bucket, prefix, search }, pageParam),
    getNextPageParam: (lastPage) => lastPage.nextMarker,
  });
}

// Returns the promise so the mutation stays pending until the table reloads:
// the button keeps loading until the modal closes together with the fresh data
export function useInvalidateObjects() {
  const queryClient = useQueryClient();

  return (...buckets: string[]) =>
    Promise.all(
      buckets.map((bucket) => queryClient.invalidateQueries({ queryKey: objectsQueryKey(bucket) })),
    );
}

export function useCreateFolder(bucket: string) {
  const s3 = useS3Service();
  const invalidate = useInvalidateObjects();

  return useMutation({
    mutationFn: (key: string) => s3.createFolder(bucket, key),
    onSuccess: () => invalidate(bucket),
  });
}

export function useDeleteObjects(bucket: string) {
  const s3 = useS3Service();

  // Only refresh lists: the deleted object's details would 404, flipping the page to "not found"
  // and unmounting the modal before it navigates back to the folder
  return useInvalidatingMutation(
    (rows: ObjectRow[]) => s3.deleteObjectRows(bucket, rows),
    ...Object.values(OBJECT_LISTS).map((list) => objectListQueryKey(bucket, list)),
  );
}

export function useTransfer(bucket: string) {
  const s3 = useS3Service();
  const invalidate = useInvalidateObjects();

  return useMutation({
    mutationFn: (input: TransferInput) => s3.transferObjects(bucket, input),
    onSuccess: (_result, input) => invalidate(bucket, input.destinationBucket),
  });
}
