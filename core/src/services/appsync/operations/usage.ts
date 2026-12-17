import {
  DeleteDataSourceCommand,
  DeleteFunctionCommand,
  type AppSyncClient,
} from "@aws-sdk/client-appsync";
import { usedByText } from "#shared/utils/format.ts";
import { readSchema, schemaTypeNames, usageOf } from "#services/appsync/apis.ts";
import { listFunctions } from "./functions.ts";
import { listResolvers } from "./resolvers.ts";
import { getSchema } from "./schema.ts";

export async function apiUsage(appsync: AppSyncClient, apiId: string) {
  const types = readSchema((await getSchema(appsync, apiId)) ?? "");
  const [resolvers, functions] = await Promise.all([
    listResolvers(appsync, apiId, schemaTypeNames(types)),
    listFunctions(appsync, apiId),
  ]);

  return usageOf(resolvers, functions);
}

function refuseUsed(users: readonly string[] = []) {
  const usedBy = usedByText(users);
  if (usedBy) throw new Error(usedBy);
}

/** Floci deletes a data source that is in use, then queries through it fail. */
export async function deleteDataSource(appsync: AppSyncClient, apiId: string, name: string) {
  refuseUsed((await apiUsage(appsync, apiId)).dataSources.get(name));
  await appsync.send(new DeleteDataSourceCommand({ apiId, name }));
}

/** Floci deletes a function that a pipeline runs, then that pipeline fails. */
export async function deleteFunction(appsync: AppSyncClient, apiId: string, functionId: string) {
  refuseUsed((await apiUsage(appsync, apiId)).functions.get(functionId));
  await appsync.send(new DeleteFunctionCommand({ apiId, functionId }));
}
