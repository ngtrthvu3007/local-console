import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useInvalidatingMutation } from "@shared/hooks/useInvalidatingMutation.ts";
import { readSchema, schemaTypeNames } from "@localconsole/core/appsync";
import { APPSYNC_QUERY_ROOT } from "./useApis.ts";
import { useAppSyncService } from "./useAppSyncService.ts";

const schemaQueryKey = (apiId: string) => [APPSYNC_QUERY_ROOT, "schema", apiId];

export function useSchema(apiId: string) {
  const appsync = useAppSyncService();

  return useQuery({ queryKey: schemaQueryKey(apiId), queryFn: () => appsync.getSchema(apiId) });
}

export function useSaveSchema(apiId: string) {
  const appsync = useAppSyncService();

  return useInvalidatingMutation(
    (sdl: string) => appsync.saveSchema(apiId, sdl),
    [APPSYNC_QUERY_ROOT],
  );
}

// Types / fields come from the saved SDL because Floci's ListTypes is empty; types null = SDL could not be parsed
export function useSchemaTypes(apiId: string) {
  const schema = useSchema(apiId);
  const types = useMemo(() => readSchema(schema.data ?? ""), [schema.data]);
  return { schema, types, typeNames: schemaTypeNames(types) };
}
