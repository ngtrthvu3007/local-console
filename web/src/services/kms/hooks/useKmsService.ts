import { KMSClient } from "@aws-sdk/client-kms";
import { createKmsService } from "@localconsole/core/kms";
import { useCoreService } from "@shared/aws.ts";

export const useKmsService = () => useCoreService(KMSClient, createKmsService);
