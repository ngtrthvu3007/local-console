import { useQuery } from "@tanstack/react-query";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { RESOURCE_INDEX_STALE_MS } from "../constants.ts";

export const CLOUDFORMATION_QUERY_ROOT = "cloudformation";
export const resourceIndexQueryKey = [CLOUDFORMATION_QUERY_ROOT, "resource-index"];

// StackLink is on every page: the CloudFormation SDK loads lazily, outside the main bundle (don't statically import stackLookup.ts or core's CloudFormation barrel here)
export function useResourceIndex() {
  const { region } = useLoadedConfig();

  return useQuery({
    queryKey: [...resourceIndexQueryKey, region],
    staleTime: RESOURCE_INDEX_STALE_MS,
    retry: false,
    queryFn: async () => (await import("../stackLookup.ts")).loadStackLookup(region),
  });
}
