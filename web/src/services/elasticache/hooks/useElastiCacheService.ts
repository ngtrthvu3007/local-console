import { ElastiCacheClient } from "@aws-sdk/client-elasticache";
import { createElastiCacheService } from "@localconsole/core/elasticache";
import { useCoreService } from "@shared/aws.ts";

export const useElastiCacheService = () =>
  useCoreService(ElastiCacheClient, createElastiCacheService);
