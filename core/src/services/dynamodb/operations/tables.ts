import type { z } from "zod";
import {
  CreateTableCommand,
  DeleteTableCommand,
  DescribeTableCommand,
  paginateListTables,
  type DynamoDBClient,
  type KeySchemaElement,
} from "@aws-sdk/client-dynamodb";
import { collectPages } from "#shared/aws/pagination.ts";
import { runEach } from "#shared/utils/bulk.ts";
import {
  BILLING_MODE_ON_DEMAND,
  KEY_TYPE_HASH,
  KEY_TYPE_RANGE,
  PROJECTION_ALL,
  SSE_TYPE_KMS,
  TABLE_ENCRYPTION,
  type TableEncryption,
} from "#services/dynamodb/constants.ts";
import { keyAttributesOf, type IndexKeys, type KeyAttribute } from "#services/dynamodb/keys.ts";
import type { createTableSchema } from "#services/dynamodb/schemas.ts";

export interface CreateTableInput {
  name: string;
  keys: IndexKeys;
  indexes: { name: string; keys: IndexKeys }[];
  encryption: TableEncryption;
  kmsKeyId: string;
}

const toIndexKeys = (partitionKey: KeyAttribute, sortKey: KeyAttribute): IndexKeys => ({
  partitionKey,
  sortKey: sortKey.name ? sortKey : undefined,
});

export const toCreateTableInput = (
  values: z.output<typeof createTableSchema>,
): CreateTableInput => ({
  name: values.name,
  keys: toIndexKeys(values.partitionKey, values.sortKey),
  indexes: values.indexes.map((index) => ({
    name: index.name,
    keys: toIndexKeys(index.partitionKey, index.sortKey),
  })),
  encryption: values.encryption,
  kmsKeyId: values.encryption === TABLE_ENCRYPTION.customer ? values.kmsKeyId : "",
});

export const getTable = async (dynamodb: DynamoDBClient, table: string) =>
  (await dynamodb.send(new DescribeTableCommand({ TableName: table }))).Table!;

export async function listTables(dynamodb: DynamoDBClient) {
  const names = await collectPages(
    paginateListTables({ client: dynamodb }, {}),
    (page) => page.TableNames,
  );

  // Local setups have few tables, so describe each one in parallel
  return Promise.all(names.map((name) => getTable(dynamodb, name)));
}

const keySchemaElements = ({ partitionKey, sortKey }: IndexKeys): KeySchemaElement[] => [
  { AttributeName: partitionKey.name, KeyType: KEY_TYPE_HASH },
  ...(sortKey ? [{ AttributeName: sortKey.name, KeyType: KEY_TYPE_RANGE }] : []),
];

export function createTable(
  dynamodb: DynamoDBClient,
  { name, keys, indexes, encryption, kmsKeyId }: CreateTableInput,
) {
  // Declare each key attribute once, even when the table and several indexes use it
  const attributes = new Map(
    [keys, ...indexes.map((index) => index.keys)]
      .flatMap(keyAttributesOf)
      .map((key) => [key.name, key.type]),
  );

  return dynamodb.send(
    new CreateTableCommand({
      TableName: name,
      BillingMode: BILLING_MODE_ON_DEMAND,
      // AWS-owned key is the default: send no SSESpecification
      SSESpecification:
        encryption === TABLE_ENCRYPTION.awsOwned
          ? undefined
          : { Enabled: true, SSEType: SSE_TYPE_KMS, KMSMasterKeyId: kmsKeyId || undefined },
      AttributeDefinitions: [...attributes].map(([attributeName, type]) => ({
        AttributeName: attributeName,
        AttributeType: type,
      })),
      KeySchema: keySchemaElements(keys),
      GlobalSecondaryIndexes: indexes.length
        ? indexes.map((index) => ({
            IndexName: index.name,
            KeySchema: keySchemaElements(index.keys),
            Projection: { ProjectionType: PROJECTION_ALL },
          }))
        : undefined,
    }),
  );
}

export const deleteTables = (dynamodb: DynamoDBClient, tables: readonly string[]) =>
  runEach(tables, String, (table) => dynamodb.send(new DeleteTableCommand({ TableName: table })));
