import {
  CreateApiKeyCommand,
  CreateGraphqlApiCommand,
  DeleteGraphqlApiCommand,
  GetGraphqlApiCommand,
  UpdateGraphqlApiCommand,
  paginateListGraphqlApis,
  type AppSyncClient,
  type UpdateGraphqlApiRequest,
} from "@aws-sdk/client-appsync";
import { orEmptyWhenNotFound } from "#shared/aws/errors.ts";
import { collectPages } from "#shared/aws/pagination.ts";
import { errorMessage } from "#shared/utils/errorMessage.ts";
import { apiKeyExpires } from "#services/appsync/apis.ts";
import { API_KEY_DAYS, AUTH_TYPES, COGNITO_DEFAULT_ACTION } from "#services/appsync/constants.ts";
import { STARTER_SCHEMA } from "#services/appsync/resolverTemplates.ts";
import type { CreateApiForm } from "#services/appsync/schemas.ts";
import { saveSchema } from "./schema.ts";

export const listApis = (appsync: AppSyncClient) =>
  collectPages(paginateListGraphqlApis({ client: appsync }, {}), (page) => page.graphqlApis);

export const getApi = (appsync: AppSyncClient, apiId: string) =>
  orEmptyWhenNotFound(
    async () => (await appsync.send(new GetGraphqlApiCommand({ apiId }))).graphqlApi ?? null,
    null,
  );

// New APIs get a starter schema: GetIntrospectionSchema returns 404 for an API without one
export async function createApi(
  appsync: AppSyncClient,
  region: string,
  { name, authType, userPoolId }: CreateApiForm,
) {
  const { graphqlApi } = await appsync.send(
    new CreateGraphqlApiCommand({
      name: name.trim(),
      authenticationType: authType,
      userPoolConfig:
        authType === AUTH_TYPES.cognito
          ? { userPoolId, awsRegion: region, defaultAction: COGNITO_DEFAULT_ACTION }
          : undefined,
    }),
  );
  const apiId = graphqlApi?.apiId ?? "";
  // The API exists by now: on a later failure open it and report, not "not created" (a retry would duplicate it)
  try {
    await saveSchema(appsync, apiId, STARTER_SCHEMA);
    if (authType === AUTH_TYPES.apiKey) {
      await appsync.send(
        new CreateApiKeyCommand({
          apiId,
          expires: apiKeyExpires(API_KEY_DAYS.default, Date.now()),
        }),
      );
    }
    return { apiId };
  } catch (error) {
    return { apiId, setupError: errorMessage(error) };
  }
}

export const updateApi = (appsync: AppSyncClient, update: UpdateGraphqlApiRequest) =>
  appsync.send(new UpdateGraphqlApiCommand(update));

export const deleteApi = (appsync: AppSyncClient, apiId: string) =>
  appsync.send(new DeleteGraphqlApiCommand({ apiId }));
