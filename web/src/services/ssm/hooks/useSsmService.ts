import { SSMClient } from "@aws-sdk/client-ssm";
import { createSsmService } from "@localconsole/core/ssm";
import { useCoreService } from "@shared/aws.ts";

export const useSsmService = () => useCoreService(SSMClient, createSsmService);
