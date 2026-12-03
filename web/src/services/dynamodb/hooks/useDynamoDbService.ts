import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { createDynamoDbService } from "@localconsole/core/dynamodb";
import { useCoreService } from "@shared/aws.ts";

export const useDynamoDbService = () => useCoreService(DynamoDBClient, createDynamoDbService);
