import { useQuery } from "@tanstack/react-query";
import type { AliasInput } from "@localconsole/core/kms";
import { useInvalidatingMutation } from "@shared/hooks/useInvalidatingMutation.ts";
import { KMS_QUERY_ROOT } from "./useKeys.ts";
import { useKmsService } from "./useKmsService.ts";

export function useAllAliases() {
  const kms = useKmsService();

  return useQuery({ queryKey: [KMS_QUERY_ROOT, "aliases"], queryFn: kms.listAliases });
}

export function useSaveAlias() {
  const kms = useKmsService();

  return useInvalidatingMutation((input: AliasInput) => kms.saveAlias(input), [KMS_QUERY_ROOT]);
}

export function useDeleteAlias() {
  const kms = useKmsService();

  return useInvalidatingMutation((name: string) => kms.deleteAlias(name), [KMS_QUERY_ROOT]);
}
