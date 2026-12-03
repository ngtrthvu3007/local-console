import { useQuery } from "@tanstack/react-query";
import { useInvalidatingMutation } from "@shared/hooks/useInvalidatingMutation.ts";
import type { SaveFunctionInput } from "@localconsole/core/appsync";
import { APPSYNC_QUERY_ROOT } from "./useApis.ts";
import { useAppSyncService } from "./useAppSyncService.ts";

export const functionsQueryKey = (apiId: string) => [APPSYNC_QUERY_ROOT, "functions", apiId];

export function useApiFunctions(apiId: string) {
  const appsync = useAppSyncService();

  return useQuery({
    queryKey: functionsQueryKey(apiId),
    queryFn: () => appsync.listFunctions(apiId),
  });
}

export function useSaveFunction(apiId: string) {
  const appsync = useAppSyncService();

  return useInvalidatingMutation(
    (input: SaveFunctionInput) => appsync.saveFunction(apiId, input),
    functionsQueryKey(apiId),
  );
}

export function useDeleteFunction(apiId: string) {
  const appsync = useAppSyncService();

  return useInvalidatingMutation(
    (functionId: string) => appsync.deleteFunction(apiId, functionId),
    functionsQueryKey(apiId),
  );
}
