import { useQuery } from "@tanstack/react-query";
import { useInvalidatingMutation } from "@shared/hooks/useInvalidatingMutation.ts";
import type { SaveDataSourceInput } from "@localconsole/core/appsync";
import { APPSYNC_QUERY_ROOT } from "./useApis.ts";
import { useAppSyncService } from "./useAppSyncService.ts";

const dataSourcesQueryKey = (apiId: string) => [APPSYNC_QUERY_ROOT, "data-sources", apiId];

export function useDataSources(apiId: string) {
  const appsync = useAppSyncService();

  return useQuery({
    queryKey: dataSourcesQueryKey(apiId),
    queryFn: () => appsync.listDataSources(apiId),
  });
}

export function useSaveDataSource(apiId: string) {
  const appsync = useAppSyncService();

  return useInvalidatingMutation(
    (input: SaveDataSourceInput) => appsync.saveDataSource(apiId, input),
    dataSourcesQueryKey(apiId),
  );
}

export function useDeleteDataSource(apiId: string) {
  const appsync = useAppSyncService();

  return useInvalidatingMutation(
    (name: string) => appsync.deleteDataSource(apiId, name),
    dataSourcesQueryKey(apiId),
  );
}
