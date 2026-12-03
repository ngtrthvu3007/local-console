import { RDSClient } from "@aws-sdk/client-rds";
import { createRdsService } from "@localconsole/core/rds";
import { useCoreService } from "@shared/aws.ts";

export const useRdsService = () => useCoreService(RDSClient, createRdsService);
