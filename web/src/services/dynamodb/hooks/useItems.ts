import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  exportText,
  itemId,
  type IndexKeys,
  type Item,
  type ItemSearchInput,
  type PutItemInput,
} from "@localconsole/core/dynamodb";
import { downloadBlob } from "@shared/download.ts";
import { useDynamoDbService } from "./useDynamoDbService.ts";
import { tableQueryKey, useInvalidateTable } from "./useTables.ts";

const itemsQueryKey = (table: string) => tableQueryKey(table, "items");

export interface SearchRequest extends ItemSearchInput {
  // Re-running the same search still reloads from page one
  runId: number;
}

export function useItemPages(table: string, request?: SearchRequest) {
  const dynamodb = useDynamoDbService();

  return useInfiniteQuery({
    queryKey: [...itemsQueryKey(table), request?.runId, request?.search, request?.limit],
    enabled: Boolean(request),
    initialPageParam: undefined as Item | undefined,
    queryFn: ({ pageParam }) => dynamodb.searchItems(table, request!, pageParam),
    getNextPageParam: (page) => page.lastKey,
  });
}

function useInvalidateItems(table: string) {
  const queryClient = useQueryClient();
  const invalidateTable = useInvalidateTable();

  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: itemsQueryKey(table) }),
      invalidateTable(table),
    ]);
}

export function usePutItem(table: string) {
  const dynamodb = useDynamoDbService();
  const invalidate = useInvalidateItems(table);

  return useMutation({
    mutationFn: (input: PutItemInput) => dynamodb.putItem(table, input),
    onSuccess: invalidate,
  });
}

export function useDeleteItems(table: string, keys: IndexKeys) {
  const dynamodb = useDynamoDbService();
  const invalidate = useInvalidateItems(table);

  return useMutation({
    mutationFn: (items: Item[]) => dynamodb.deleteItems(table, keys, items),
    onSuccess: invalidate,
  });
}

export function useDeleteAllItems(
  table: string,
  keys: IndexKeys,
  onProgress: (done: number) => void,
) {
  const dynamodb = useDynamoDbService();
  const invalidate = useInvalidateItems(table);

  return useMutation({
    mutationFn: () => dynamodb.deleteAllItems(table, keys, onProgress),
    onSuccess: invalidate,
  });
}

export function useImportItems(table: string, keys: IndexKeys, onProgress: (done: number) => void) {
  const dynamodb = useDynamoDbService();
  const invalidate = useInvalidateItems(table);

  return useMutation({
    mutationFn: (items: Item[]) => dynamodb.importItems(table, keys, items, onProgress),
    onSuccess: invalidate,
  });
}

// The table row may be stale or index-only, so a PutItem overwrite would lose the rest. gcTime 0: always read fresh
export function useFullItem(table: string, item: Item | undefined, keys: IndexKeys) {
  const dynamodb = useDynamoDbService();

  return useQuery({
    queryKey: [...itemsQueryKey(table), "item", item ? itemId(item, keys) : undefined],
    enabled: Boolean(item),
    gcTime: 0,
    queryFn: () => dynamodb.getItem(table, item!, keys),
  });
}

const EXPORT_MIME_TYPE = "application/json";
const EXPORT_EXTENSION = ".json";

// DynamoDB JSON so big numbers, Sets and Binary aren't lost
export function useExportTable(table: string) {
  const dynamodb = useDynamoDbService();

  return useMutation({
    mutationFn: async () => {
      const items = await dynamodb.scanAllItems(table);

      downloadBlob(`${table}${EXPORT_EXTENSION}`, exportText(items), EXPORT_MIME_TYPE);
      return items.length;
    },
  });
}
