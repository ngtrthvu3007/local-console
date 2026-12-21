import { useQuery } from "@tanstack/react-query";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { TERRAFORM_INDEX_STALE_MS, TERRAFORM_QUERY_ROOT } from "../constants.ts";

/** StackLink is on every page: the S3 SDK and zod load lazily, outside the main bundle (don't statically import terraformLookup.ts or core's Terraform barrel here). */
export function useTerraformIndex() {
  const { region } = useLoadedConfig();

  return useQuery({
    queryKey: [TERRAFORM_QUERY_ROOT, "index", region],
    staleTime: TERRAFORM_INDEX_STALE_MS,
    retry: false,
    queryFn: async () => (await import("../terraformLookup.ts")).loadTerraformLookup(region),
  });
}
