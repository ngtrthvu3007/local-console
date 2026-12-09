import type { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { bindClient } from "#shared/utils/bindClient.ts";
import {
  deleteAllItems,
  deleteItems,
  getItem,
  importItems,
  putItem,
  scanAllItems,
  searchItems,
} from "./operations/items.ts";
import { getTimeToLive, updateStream, updateTimeToLive } from "./operations/settings.ts";
import { createTable, deleteTables, getTable, listTables } from "./operations/tables.ts";

export const createDynamoDbService = (dynamodb: DynamoDBClient) =>
  bindClient(dynamodb, {
    listTables,
    getTable,
    createTable,
    deleteTables,
    getTimeToLive,
    updateTimeToLive,
    updateStream,
    searchItems,
    getItem,
    putItem,
    deleteItems,
    deleteAllItems,
    importItems,
    scanAllItems,
  });

export type DynamoDbService = ReturnType<typeof createDynamoDbService>;
