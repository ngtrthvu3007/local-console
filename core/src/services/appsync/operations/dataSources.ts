import {
  CreateDataSourceCommand,
  UpdateDataSourceCommand,
  paginateListDataSources,
  type AppSyncClient,
  type CreateDataSourceRequest,
  type DataSource,
} from "@aws-sdk/client-appsync";
import { collectPages } from "#shared/aws/pagination.ts";
import { DATA_SOURCE_TYPE_LOCKED, DATA_SOURCE_TYPES } from "#services/appsync/constants.ts";
import type { DataSourceForm } from "#services/appsync/schemas.ts";

/** current is the data source being edited: what the form does not show on it is kept. */
export type SaveDataSourceInput = DataSourceForm & { current?: DataSource };

export const listDataSources = (appsync: AppSyncClient, apiId: string) =>
  collectPages(paginateListDataSources({ client: appsync }, { apiId }), (page) => page.dataSources);

// serviceRoleArn is omitted: Floci needs no role to call tables / functions
export async function saveDataSource(
  appsync: AppSyncClient,
  region: string,
  apiId: string,
  { current, ...form }: SaveDataSourceInput,
) {
  if (current && current.type !== form.type) throw new Error(DATA_SOURCE_TYPE_LOCKED);

  const input: CreateDataSourceRequest = {
    apiId,
    name: form.name.trim(),
    type: form.type,
    description: form.description,
    dynamodbConfig:
      form.type === DATA_SOURCE_TYPES.dynamodb
        ? { ...current?.dynamodbConfig, tableName: form.tableName, awsRegion: region }
        : undefined,
    lambdaConfig:
      form.type === DATA_SOURCE_TYPES.lambda ? { lambdaFunctionArn: form.functionArn } : undefined,
  };
  return appsync.send(
    current ? new UpdateDataSourceCommand(input) : new CreateDataSourceCommand(input),
  );
}
