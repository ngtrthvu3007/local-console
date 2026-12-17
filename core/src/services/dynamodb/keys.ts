import type { KeySchemaElement, TableDescription } from "@aws-sdk/client-dynamodb";
import { KEY_TYPE_HASH, KEY_TYPE_RANGE, type KeyType } from "./constants.ts";

export interface KeyAttribute {
  name: string;
  type: KeyType;
}

export interface IndexKeys {
  partitionKey: KeyAttribute;
  sortKey?: KeyAttribute;
}

const indexesOf = (table: TableDescription) => [
  ...(table.GlobalSecondaryIndexes ?? []),
  ...(table.LocalSecondaryIndexes ?? []),
];

export function keySchemaOf(table: TableDescription, indexName?: string): IndexKeys {
  const schema = indexName
    ? indexesOf(table).find((index) => index.IndexName === indexName)?.KeySchema
    : table.KeySchema;

  const attributeOf = (element?: KeySchemaElement): KeyAttribute | undefined => {
    if (!element?.AttributeName) return undefined;

    const definition = table.AttributeDefinitions?.find(
      (attribute) => attribute.AttributeName === element.AttributeName,
    );

    return { name: element.AttributeName, type: definition?.AttributeType as KeyType };
  };

  return {
    partitionKey: attributeOf(schema?.find((element) => element.KeyType === KEY_TYPE_HASH))!,
    sortKey: attributeOf(schema?.find((element) => element.KeyType === KEY_TYPE_RANGE)),
  };
}

export interface NamedIndexKeys {
  name: string;
  keys: IndexKeys;
}

export const indexKeysOf = (table: TableDescription): NamedIndexKeys[] =>
  indexesOf(table).map(({ IndexName = "" }) => ({
    name: IndexName,
    keys: keySchemaOf(table, IndexName),
  }));

export const keyAttributesOf = (keys: IndexKeys) =>
  [keys.partitionKey, keys.sortKey].filter((key) => key !== undefined);

export const indexCountOf = (table: TableDescription) =>
  (table.GlobalSecondaryIndexes?.length ?? 0) + (table.LocalSecondaryIndexes?.length ?? 0);
