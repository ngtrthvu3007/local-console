import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createTerraformService } from "@localconsole/core/terraform";
import { useS3Client } from "../../s3/hooks/useS3Service.ts";
import { TERRAFORM_QUERY_ROOT } from "../constants.ts";

const statesQueryKey = [TERRAFORM_QUERY_ROOT, "states"];
const stateQueryKey = (bucket: string, key: string) => [TERRAFORM_QUERY_ROOT, "state", bucket, key];

function useTerraformService() {
  const s3 = useS3Client();

  return useMemo(() => createTerraformService(s3), [s3]);
}

export function useStates() {
  const terraform = useTerraformService();

  return useQuery({ queryKey: statesQueryKey, queryFn: terraform.listStates });
}

export function useStateDetail(bucket: string, key: string) {
  const terraform = useTerraformService();

  return useQuery({
    queryKey: stateQueryKey(bucket, key),
    queryFn: () => terraform.getState(bucket, key),
    retry: false,
  });
}

export function useForceUnlock(bucket: string, key: string) {
  const terraform = useTerraformService();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (lockId: string) => terraform.forceUnlock(bucket, key, lockId),
    onSettled: () => queryClient.invalidateQueries({ queryKey: [TERRAFORM_QUERY_ROOT] }),
  });
}
