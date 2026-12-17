import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { createDynamoDbService } from "@localconsole/core/dynamodb";
import { awsClient } from "@localconsole/core/shared";
import { proxyEndpoint } from "@shared/aws.ts";

export const getTableIn = (region: string, table: string) =>
  createDynamoDbService(awsClient(DynamoDBClient, { region, endpoint: proxyEndpoint() })).getTable(
    table,
  );
