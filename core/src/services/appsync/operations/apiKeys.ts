import {
  CreateApiKeyCommand,
  DeleteApiKeyCommand,
  paginateListApiKeys,
  type AppSyncClient,
} from "@aws-sdk/client-appsync";
import type { z } from "zod";
import { collectPages } from "#shared/aws/pagination.ts";
import { apiKeyExpires } from "#services/appsync/apis.ts";
import type { apiKeySchema } from "#services/appsync/schemas.ts";

export type NewApiKey = z.output<typeof apiKeySchema>;

export const listApiKeys = (appsync: AppSyncClient, apiId: string) =>
  collectPages(paginateListApiKeys({ client: appsync }, { apiId }), (page) => page.apiKeys);

export const createApiKey = async (
  appsync: AppSyncClient,
  apiId: string,
  { description, days }: NewApiKey,
) =>
  (
    await appsync.send(
      new CreateApiKeyCommand({
        apiId,
        description: description || undefined,
        expires: apiKeyExpires(days, Date.now()),
      }),
    )
  ).apiKey?.id ?? "";

export const deleteApiKey = (appsync: AppSyncClient, apiId: string, id: string) =>
  appsync.send(new DeleteApiKeyCommand({ apiId, id }));
