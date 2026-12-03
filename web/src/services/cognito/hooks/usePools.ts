import { useQuery } from "@tanstack/react-query";
import { useInvalidatingMutation } from "@shared/hooks/useInvalidatingMutation.ts";
import type { UserPoolType } from "@aws-sdk/client-cognito-identity-provider";
import type { PoolChange } from "@localconsole/core/cognito";
import { LAMBDA_QUERY_ROOT } from "../../lambda/hooks/useFunctions.ts";
import { COGNITO_QUERY_ROOT, useCognitoService } from "./useCognitoService.ts";

const poolsQueryKey = [COGNITO_QUERY_ROOT, "pools"];
const poolQueryKey = (poolId: string) => [COGNITO_QUERY_ROOT, "pool", poolId];

export function useUserPools() {
  const cognito = useCognitoService();

  return useQuery({ queryKey: poolsQueryKey, queryFn: cognito.listUserPools });
}

export function useUserPool(poolId: string) {
  const cognito = useCognitoService();

  return useQuery({
    queryKey: poolQueryKey(poolId),
    retry: false,
    queryFn: () => cognito.getUserPool(poolId),
  });
}

export function useCreateUserPool() {
  const cognito = useCognitoService();

  return useInvalidatingMutation(cognito.createUserPool, poolsQueryKey);
}

export function useDeleteUserPools() {
  const cognito = useCognitoService();

  // Pool bị xóa thì trigger của Lambda trỏ tới nó cũng đổi
  return useInvalidatingMutation(cognito.deleteUserPools, poolsQueryKey, [LAMBDA_QUERY_ROOT]);
}

export function useUpdateUserPool(poolId: string) {
  const cognito = useCognitoService();

  // Trigger đổi thì tab Triggers của Lambda cũng đổi
  return useInvalidatingMutation(
    (change: PoolChange | ((fresh: UserPoolType) => PoolChange)) =>
      cognito.updateUserPool(poolId, change),
    poolQueryKey(poolId),
    poolsQueryKey,
    [LAMBDA_QUERY_ROOT],
  );
}

// Domain nằm trong DescribeUserPool.Domain nên chỉ cần làm mới pool
export function useCreateDomain(poolId: string) {
  const cognito = useCognitoService();

  return useInvalidatingMutation(
    (domain: string) => cognito.createDomain(poolId, domain),
    poolQueryKey(poolId),
  );
}

export function useDeleteDomain(poolId: string) {
  const cognito = useCognitoService();

  return useInvalidatingMutation(
    (domain: string) => cognito.deleteDomain(poolId, domain),
    poolQueryKey(poolId),
  );
}
