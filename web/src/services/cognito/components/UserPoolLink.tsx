import { ReferenceLink } from "@shared/components";
import { isNotFoundError } from "@localconsole/core/shared";
import { useUserPool } from "../hooks/usePools.ts";
import { cognitoRoutes } from "@localconsole/core/cognito";

export function UserPoolLink({ poolId }: { poolId: string }) {
  const pool = useUserPool(poolId);
  return (
    <ReferenceLink
      name={pool.data?.Name ?? poolId}
      href={cognitoRoutes.pool(poolId)}
      missing={Boolean(pool.error) && isNotFoundError(pool.error)}
    />
  );
}
