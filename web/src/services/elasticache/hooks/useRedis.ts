import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import { fetchJson } from "@localconsole/core/shared";
import {
  REDIS_ERROR_CODES,
  type CreateKeyInput,
  type KeyPage,
  type KeyUpdate,
  type KeyValue,
  type RedisKeyType,
  type ServerInfo,
  type TtlInput,
} from "@server/routes/redis/contract.ts";
import { regionHeader } from "@shared/hooks/useRegion.ts";
import { REDIS_API_PATH, START_CURSOR } from "../constants.ts";

const redisQueryKey = (cluster: string) => ["elasticache", "redis", cluster];
const keyValuesQueryKey = (cluster: string) => [...redisQueryKey(cluster), "key"];

const keyValueQueryKey = (cluster: string, name: string | undefined) => [
  ...keyValuesQueryKey(cluster),
  name,
];

const JSON_HEADERS = { "Content-Type": "application/json" };

function redisUrl(cluster: string, path: string, query: Record<string, string | undefined> = {}) {
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) if (value) search.set(name, value);
  const queryText = search.size ? `?${search}` : "";
  return `${REDIS_API_PATH}/${encodeURIComponent(cluster)}/${path}${queryText}`;
}

const get = <T>(url: string) => fetchJson<T>(url, { headers: regionHeader() });

const send = <T>(url: string, method: string, body?: unknown) =>
  fetchJson<T>(url, {
    method,
    headers: { ...JSON_HEADERS, ...regionHeader() },
    body: JSON.stringify(body ?? {}),
  });

export const errorCode = (error: unknown) => (error as { code?: string } | null)?.code;
export const isKeyNotFound = (error: unknown) => errorCode(error) === REDIS_ERROR_CODES.keyNotFound;

export interface KeyFilter {
  pattern: string;
  type?: RedisKeyType;
}

// runId: re-running the same search still reloads from the start.
export function useKeyPages(cluster: string, filter: KeyFilter, runId: number, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: [...redisQueryKey(cluster), "keys", filter, runId],
    enabled,
    initialPageParam: START_CURSOR,
    queryFn: ({ pageParam }) =>
      get<KeyPage>(
        redisUrl(cluster, "keys", {
          pattern: filter.pattern,
          type: filter.type,
          cursor: pageParam,
        }),
      ),
    getNextPageParam: (page) => page.cursor ?? undefined,
    retry: false,
  });
}

export function mergeKeyPages(pages: KeyValue[]): KeyValue {
  const latest = pages[pages.length - 1];
  if (!("items" in latest)) return latest;
  const items = pages.flatMap<unknown>((page) => ("items" in page ? page.items : []));
  return { ...latest, items } as KeyValue;
}

export function useKeyValue(cluster: string, name: string | undefined) {
  return useInfiniteQuery({
    queryKey: keyValueQueryKey(cluster, name),
    enabled: Boolean(name),
    initialPageParam: START_CURSOR,
    queryFn: ({ pageParam }) =>
      get<KeyValue>(redisUrl(cluster, "key", { name, cursor: pageParam })),
    getNextPageParam: (page) => ("cursor" in page ? (page.cursor ?? undefined) : undefined),
    retry: false,
  });
}

export type KeyValueQuery = ReturnType<typeof useKeyValue>;

export function useServerInfo(cluster: string, enabled: boolean) {
  return useQuery({
    queryKey: [...redisQueryKey(cluster), "info"],
    enabled,
    queryFn: () => get<ServerInfo>(redisUrl(cluster, "info")),
    retry: false,
  });
}

// Refresh all of the cluster's Redis data except the deleted key (an open panel would get 404)
function useRedisMutation<TInput>(
  cluster: string,
  request: (input: TInput) => Promise<unknown>,
  removedKeys: (input: TInput) => QueryKey[] = () => [],
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: request,
    onSuccess: (_result, input) => {
      const queryCache = queryClient.getQueryCache();

      const removed = new Set(
        removedKeys(input).flatMap((queryKey) => queryCache.findAll({ queryKey })),
      );

      return queryClient.invalidateQueries({
        queryKey: redisQueryKey(cluster),
        predicate: (query) => !removed.has(query),
      });
    },
  });
}

export const useCreateKey = (cluster: string) =>
  useRedisMutation(cluster, (input: CreateKeyInput) =>
    send(redisUrl(cluster, "keys"), "POST", input),
  );

export const useDeleteKeys = (cluster: string) =>
  useRedisMutation(
    cluster,
    (names: string[]) =>
      send<{ deleted: number }>(redisUrl(cluster, "keys/delete"), "POST", { names }),
    (names) => names.map((name) => keyValueQueryKey(cluster, name)),
  );

export const useUpdateKey = (cluster: string, name: string) =>
  useRedisMutation(cluster, (update: KeyUpdate) =>
    send(redisUrl(cluster, "key", { name }), "PATCH", update),
  );

export const useSetTtl = (cluster: string, name: string) =>
  useRedisMutation(cluster, (input: TtlInput) =>
    send(redisUrl(cluster, "key/ttl", { name }), "PUT", input),
  );

export const useFlushDatabase = (cluster: string) =>
  useRedisMutation(
    cluster,
    () => send(redisUrl(cluster, "flush"), "POST"),
    () => [keyValuesQueryKey(cluster)],
  );
