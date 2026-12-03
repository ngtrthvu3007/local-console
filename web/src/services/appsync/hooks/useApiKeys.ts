import { useQuery } from "@tanstack/react-query";
import { useInvalidatingMutation } from "@shared/hooks/useInvalidatingMutation.ts";
import type { NewApiKey } from "@localconsole/core/appsync";
import { APPSYNC_QUERY_ROOT } from "./useApis.ts";
import { useAppSyncService } from "./useAppSyncService.ts";

const apiKeysQueryKey = (apiId: string) => [APPSYNC_QUERY_ROOT, "api-keys", apiId];

export function useApiKeys(apiId: string) {
  const appsync = useAppSyncService();

  return useQuery({ queryKey: apiKeysQueryKey(apiId), queryFn: () => appsync.listApiKeys(apiId) });
}

export function useCreateApiKey(apiId: string) {
  const appsync = useAppSyncService();

  return useInvalidatingMutation(
    (key: NewApiKey) => appsync.createApiKey(apiId, key),
    apiKeysQueryKey(apiId),
  );
}

export function useDeleteApiKey(apiId: string) {
  const appsync = useAppSyncService();

  return useInvalidatingMutation(
    (id: string) => appsync.deleteApiKey(apiId, id),
    apiKeysQueryKey(apiId),
  );
}
