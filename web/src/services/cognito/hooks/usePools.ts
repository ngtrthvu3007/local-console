import { useQuery } from "@tanstack/react-query";
import type { UserPoolType } from "@aws-sdk/client-cognito-identity-provider";
import { useInvalidatingMutation } from "@shared/hooks";
import { poolIssuer, type PoolChange } from "@localconsole/core/cognito";
import { proxyEndpoint } from "@shared/aws.ts";
import { LAMBDA_QUERY_ROOT } from "../../lambda/hooks/useFunctions.ts";
import { COGNITO_QUERY_ROOT, useCognitoService } from "./useCognitoService.ts";

const poolsQueryKey = [COGNITO_QUERY_ROOT, "pools"];
const poolQueryKey = (poolId: string) => [COGNITO_QUERY_ROOT, "pool", poolId];
const issuerQueryKey = (poolId: string) => [COGNITO_QUERY_ROOT, "issuer", poolId];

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

export function usePoolIssuer(poolId: string) {
  return useQuery({
    queryKey: issuerQueryKey(poolId),
    queryFn: () => poolIssuer(proxyEndpoint(), poolId),
  });
}

export function useCreateUserPool() {
  const cognito = useCognitoService();

  return useInvalidatingMutation(cognito.createUserPool, poolsQueryKey);
}

export function useDeleteUserPools() {
  const cognito = useCognitoService();

  // Deleting a pool also changes the Lambda triggers pointing at it
  return useInvalidatingMutation(cognito.deleteUserPools, poolsQueryKey, [LAMBDA_QUERY_ROOT]);
}

export function useUpdateUserPool(poolId: string) {
  const cognito = useCognitoService();

  // Trigger changes also show in Lambda's Triggers tab
  return useInvalidatingMutation(
    (change: PoolChange | ((fresh: UserPoolType) => PoolChange)) =>
      cognito.updateUserPool(poolId, change),
    poolQueryKey(poolId),
    poolsQueryKey,
    [LAMBDA_QUERY_ROOT],
  );
}

export function useAddCustomAttributes(poolId: string) {
  const cognito = useCognitoService();

  return useInvalidatingMutation(
    (names: string[]) => cognito.addCustomAttributes(poolId, names),
    poolQueryKey(poolId),
  );
}

// Domain lives in DescribeUserPool.Domain, so refreshing the pool is enough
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
