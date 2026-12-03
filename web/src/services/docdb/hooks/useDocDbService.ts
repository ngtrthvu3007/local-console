import { RDSClient } from "@aws-sdk/client-rds";
import { createDocDbService } from "@localconsole/core/docdb";
import { useCoreService } from "@shared/aws.ts";

export const useDocDbService = () => useCoreService(RDSClient, createDocDbService);
