import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useInvalidatingMutation } from "@shared/hooks/useInvalidatingMutation.ts";
import { ROOT_TYPES, readSchema } from "@localconsole/core/appsync";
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

const FALLBACK_TYPES = ROOT_TYPES.slice(0, 2);

// Types / fields come from the saved SDL because Floci's ListTypes is empty; types null = SDL could not be parsed
export function useSchemaTypes(apiId: string) {
  const schema = useSchema(apiId);
  const types = useMemo(() => readSchema(schema.data ?? ""), [schema.data]);
  const typeNames = types ? types.map((type) => type.name) : FALLBACK_TYPES;
  return { schema, types, typeNames };
}
