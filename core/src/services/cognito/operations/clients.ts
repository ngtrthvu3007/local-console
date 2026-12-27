import {
  CreateUserPoolClientCommand,
  DeleteUserPoolClientCommand,
  DescribeUserPoolClientCommand,
  UpdateUserPoolClientCommand,
  paginateListUserPoolClients,
  type CognitoIdentityProviderClient,
} from "@aws-sdk/client-cognito-identity-provider";
import { collectPages } from "#shared/aws/pagination.ts";
import { runEach } from "#shared/utils/bulk.ts";
import { clientIdTakenError, LIST_CLIENTS_PAGE_SIZE } from "#services/cognito/constants.ts";
import { toUpdateUserPoolClientInput } from "#services/cognito/poolUpdate.ts";
import { toClientFields, type ClientForm } from "#services/cognito/schemas.ts";

const NO_CLIENT_ERROR = "Cognito returned no app client";

export async function getClient(
  cognito: CognitoIdentityProviderClient,
  poolId: string,
  clientId: string,
) {
  const { UserPoolClient } = await cognito.send(
    new DescribeUserPoolClientCommand({ UserPoolId: poolId, ClientId: clientId }),
  );
  if (!UserPoolClient) throw new Error(NO_CLIENT_ERROR);
  return UserPoolClient;
}

async function listClientIds(cognito: CognitoIdentityProviderClient, poolId: string) {
  const clients = await collectPages(
    paginateListUserPoolClients(
      { client: cognito },
      { UserPoolId: poolId, MaxResults: LIST_CLIENTS_PAGE_SIZE },
    ),
    (page) => page.UserPoolClients,
  );
  return clients.flatMap((item) => (item.ClientId ? [item.ClientId] : []));
}

// List has no ClientSecret, so describe each client in parallel
export async function listClients(cognito: CognitoIdentityProviderClient, poolId: string) {
  const ids = await listClientIds(cognito, poolId);
  return Promise.all(ids.map((id) => getClient(cognito, poolId, id)));
}

export async function createClient(
  cognito: CognitoIdentityProviderClient,
  poolId: string,
  form: ClientForm,
) {
  // In a pool that uses client names as IDs, Floci replaces the client that has this name
  const ids = await listClientIds(cognito, poolId);
  if (ids.includes(form.name)) throw new Error(clientIdTakenError(form.name));

  const { UserPoolClient } = await cognito.send(
    new CreateUserPoolClientCommand({
      UserPoolId: poolId,
      GenerateSecret: form.generateSecret,
      ...toClientFields(form),
    }),
  );
  if (!UserPoolClient?.ClientId) throw new Error(NO_CLIENT_ERROR);
  return UserPoolClient.ClientId;
}

export async function updateClient(
  cognito: CognitoIdentityProviderClient,
  poolId: string,
  clientId: string,
  form: ClientForm,
) {
  // Fresh Describe so fields outside the form (token validity…) aren't overwritten with stale values
  const current = await getClient(cognito, poolId, clientId);

  // Send [] explicitly to clear all flows; omitting it keeps the client's old value
  await cognito.send(
    new UpdateUserPoolClientCommand(
      toUpdateUserPoolClientInput(current, {
        AllowedOAuthFlows: [],
        AllowedOAuthScopes: [],
        ...toClientFields(form),
      }),
    ),
  );
}

export const deleteClients = (
  cognito: CognitoIdentityProviderClient,
  poolId: string,
  clientIds: readonly string[],
) =>
  runEach(clientIds, String, (clientId) =>
    cognito.send(new DeleteUserPoolClientCommand({ UserPoolId: poolId, ClientId: clientId })),
  );
