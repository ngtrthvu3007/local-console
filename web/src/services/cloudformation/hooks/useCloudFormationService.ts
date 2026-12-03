import { CloudFormationClient } from "@aws-sdk/client-cloudformation";
import { createCloudFormationService } from "@localconsole/core/cloudformation";
import { useCoreService } from "@shared/aws.ts";

export const useCloudFormationService = () =>
  useCoreService(CloudFormationClient, createCloudFormationService);
