import { useQuery } from "@tanstack/react-query";
import { useInvalidatingMutation } from "@shared/hooks/useInvalidatingMutation.ts";
import { useAppSyncService } from "./useAppSyncService.ts";

export const APPSYNC_QUERY_ROOT = "appsync";
const apisQueryKey = [APPSYNC_QUERY_ROOT, "apis"];
export const apiQueryKey = (apiId: string) => [APPSYNC_QUERY_ROOT, "api", apiId];

export function useApis() {
  const appsync = useAppSyncService();

  return useQuery({ queryKey: apisQueryKey, queryFn: appsync.listApis });
}

export function useApi(apiId: string) {
  const appsync = useAppSyncService();

  return useQuery({ queryKey: apiQueryKey(apiId), queryFn: () => appsync.getApi(apiId) });
}

export function useCreateApi() {
  const appsync = useAppSyncService();

  return useInvalidatingMutation(appsync.createApi, [APPSYNC_QUERY_ROOT]);
}

export function useUpdateApi() {
  const appsync = useAppSyncService();

  return useInvalidatingMutation(appsync.updateApi, [APPSYNC_QUERY_ROOT]);
}

// Refresh only the list: refetching the deleted API returns 404 and the browser logs an error before the page navigates
export function useDeleteApi() {
  const appsync = useAppSyncService();

  return useInvalidatingMutation(appsync.deleteApi, apisQueryKey);
}
