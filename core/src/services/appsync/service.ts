import type { AppSyncClient } from "@aws-sdk/client-appsync";
import { bindClient } from "#shared/utils/bindClient.ts";
import type { CreateApiForm } from "./schemas.ts";
import { createApiKey, deleteApiKey, listApiKeys } from "./operations/apiKeys.ts";
import {
  listDataSources,
  saveDataSource,
  type SaveDataSourceInput,
} from "./operations/dataSources.ts";
import { listFunctions, saveFunction } from "./operations/functions.ts";
import { createApi, deleteApi, getApi, listApis, updateApi } from "./operations/graphqlApis.ts";
import { deleteResolver, listResolvers, saveResolver } from "./operations/resolvers.ts";
import { getSchema, saveSchema } from "./operations/schema.ts";
import { apiUsage, deleteDataSource, deleteFunction } from "./operations/usage.ts";

interface AppSyncDeps {
  region: string;
}

export const createAppSyncService = (appsync: AppSyncClient, { region }: AppSyncDeps) => ({
  ...bindClient(appsync, {
    listApis,
    getApi,
    updateApi,
    deleteApi,
    getSchema,
    saveSchema,
    listApiKeys,
    createApiKey,
    deleteApiKey,
    apiUsage,
    listDataSources,
    deleteDataSource,
    listFunctions,
    saveFunction,
    deleteFunction,
    listResolvers,
    saveResolver,
    deleteResolver,
  }),
  createApi: (form: CreateApiForm) => createApi(appsync, region, form),
  saveDataSource: (apiId: string, input: SaveDataSourceInput) =>
    saveDataSource(appsync, region, apiId, input),
});
