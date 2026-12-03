import { useQuery } from "@tanstack/react-query";
import { useInvalidatingMutation } from "@shared/hooks/useInvalidatingMutation.ts";
import type { ResolverField, SaveResolverInput } from "@localconsole/core/appsync";
import { APPSYNC_QUERY_ROOT } from "./useApis.ts";
import { useAppSyncService } from "./useAppSyncService.ts";

const resolversQueryKey = (apiId: string) => [APPSYNC_QUERY_ROOT, "resolvers", apiId];

export function useResolvers(apiId: string, typeNames: readonly string[]) {
  const appsync = useAppSyncService();

  return useQuery({
    queryKey: [...resolversQueryKey(apiId), ...typeNames],
    enabled: typeNames.length > 0,
    queryFn: () => appsync.listResolvers(apiId, typeNames),
  });
}

export function useDeleteResolver(apiId: string) {
  const appsync = useAppSyncService();

  return useInvalidatingMutation(
    (field: ResolverField) => appsync.deleteResolver(apiId, field),
    resolversQueryKey(apiId),
  );
}

export function useSaveResolver(apiId: string) {
  const appsync = useAppSyncService();

  return useInvalidatingMutation(
    (input: SaveResolverInput) => appsync.saveResolver(apiId, input),
    resolversQueryKey(apiId),
  );
}
