import {
  AddCustomAttributesCommand,
  CreateUserPoolCommand,
  CreateUserPoolDomainCommand,
  DeleteUserPoolCommand,
  DeleteUserPoolDomainCommand,
  DeletionProtectionType,
  DescribeUserPoolCommand,
  paginateListUserPools,
  UpdateUserPoolCommand,
  type CognitoIdentityProviderClient,
  type UpdateUserPoolRequest,
  type UserPoolDescriptionType,
  type UserPoolType,
} from "@aws-sdk/client-cognito-identity-provider";
import { isNotFoundError } from "#shared/aws/errors.ts";
import { collectPages } from "#shared/aws/pagination.ts";
import { NOT_AVAILABLE } from "#shared/constants.ts";
import { runEach } from "#shared/utils/bulk.ts";
import {
  DELETION_PROTECTION_ERROR,
  DOMAIN_EXISTS_ERROR,
  LIST_POOLS_PAGE_SIZE,
} from "#services/cognito/constants.ts";
import { toUpdateUserPoolInput } from "#services/cognito/poolUpdate.ts";
import {
  toCreateUserPoolInput,
  toSchemaAttributes,
  type CreatePoolForm,
} from "#services/cognito/schemas.ts";
import { triggerLabelsOf } from "#services/cognito/triggers.ts";
import { customAttributeTakenError } from "#services/cognito/users.ts";

export type PoolChange = Partial<UpdateUserPoolRequest>;

export interface PoolTrigger {
  poolId: string;
  poolName: string;
  label: string;
}

const USER_NOT_FOUND_ERROR = "UserNotFoundException";
const NO_POOL_ERROR = "Cognito returned no pool";

export const isCognitoMissing = (error: unknown) =>
  isNotFoundError(error) || (error instanceof Error && error.name === USER_NOT_FOUND_ERROR);

export const listUserPools = (cognito: CognitoIdentityProviderClient) =>
  collectPages(
    paginateListUserPools({ client: cognito }, { MaxResults: LIST_POOLS_PAGE_SIZE }),
    (page) => page.UserPools,
  );

export async function listPoolTriggers(
  cognito: CognitoIdentityProviderClient,
  functionArn: string,
): Promise<PoolTrigger[]> {
  const pools = await listUserPools(cognito);

  return pools.flatMap(({ Id: poolId = "", Name: poolName = NOT_AVAILABLE, LambdaConfig }) =>
    triggerLabelsOf(LambdaConfig, functionArn).map((label) => ({ poolId, poolName, label })),
  );
}

// Floci doesn't clear pool triggers when a function is deleted; sign-up / sign-in on that pool then fails
// (UnexpectedLambdaException), so warn before deleting
export async function listTriggerUses(
  cognito: CognitoIdentityProviderClient,
  functions: readonly { name: string; arn: string }[],
) {
  const uses = await Promise.all(
    functions.map(async ({ name, arn }) =>
      (await listPoolTriggers(cognito, arn)).map((trigger) => ({ ...trigger, fn: name })),
    ),
  );
  return uses.flat();
}

export async function getUserPool(cognito: CognitoIdentityProviderClient, poolId: string) {
  const { UserPool } = await cognito.send(new DescribeUserPoolCommand({ UserPoolId: poolId }));
  if (!UserPool) throw new Error(NO_POOL_ERROR);
  return UserPool;
}

export async function createUserPool(cognito: CognitoIdentityProviderClient, form: CreatePoolForm) {
  const { UserPool } = await cognito.send(new CreateUserPoolCommand(toCreateUserPoolInput(form)));
  if (!UserPool?.Id) throw new Error("Cognito returned no pool ID");
  return UserPool.Id;
}

export async function deleteUserPool(cognito: CognitoIdentityProviderClient, poolId = "") {
  const { UserPool } = await cognito.send(new DescribeUserPoolCommand({ UserPoolId: poolId }));
  // Check before deleting the domain so a failed pool delete doesn't lose it
  if (UserPool?.DeletionProtection === DeletionProtectionType.ACTIVE)
    throw new Error(DELETION_PROTECTION_ERROR);

  // AWS won't delete a pool that still has a domain
  if (UserPool?.Domain)
    await cognito.send(
      new DeleteUserPoolDomainCommand({ UserPoolId: poolId, Domain: UserPool.Domain }),
    );

  await cognito.send(new DeleteUserPoolCommand({ UserPoolId: poolId }));
}

export const deleteUserPools = (
  cognito: CognitoIdentityProviderClient,
  pools: readonly UserPoolDescriptionType[],
) =>
  runEach(
    pools,
    (pool) => pool.Name ?? NOT_AVAILABLE,
    (pool) => deleteUserPool(cognito, pool.Id),
  );

// Merge into the latest DescribeUserPool since AWS resets fields that aren't sent
export async function updateUserPool(
  cognito: CognitoIdentityProviderClient,
  poolId: string,
  change: PoolChange | ((fresh: UserPoolType) => PoolChange),
) {
  const pool = await getUserPool(cognito, poolId);
  const update = typeof change === "function" ? change(pool) : change;
  await cognito.send(new UpdateUserPoolCommand(toUpdateUserPoolInput(pool, update)));
}

export async function addCustomAttributes(
  cognito: CognitoIdentityProviderClient,
  poolId: string,
  names: readonly string[],
) {
  // Check first: Floci fails a taken name but still adds the other names of the same call
  const error = customAttributeTakenError(await getUserPool(cognito, poolId), names);
  if (error) throw new Error(error);
  await cognito.send(
    new AddCustomAttributesCommand({
      UserPoolId: poolId,
      CustomAttributes: toSchemaAttributes(names),
    }),
  );
}

export async function createDomain(
  cognito: CognitoIdentityProviderClient,
  poolId: string,
  domain: string,
) {
  if ((await getUserPool(cognito, poolId)).Domain) throw new Error(DOMAIN_EXISTS_ERROR);
  await cognito.send(new CreateUserPoolDomainCommand({ UserPoolId: poolId, Domain: domain }));
}

export async function deleteDomain(
  cognito: CognitoIdentityProviderClient,
  poolId: string,
  domain: string,
) {
  await cognito.send(new DeleteUserPoolDomainCommand({ UserPoolId: poolId, Domain: domain }));
}
