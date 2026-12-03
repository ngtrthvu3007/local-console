import { CloudFrontClient } from "@aws-sdk/client-cloudfront";
import { createCloudFrontService } from "@localconsole/core/cloudfront";
import { useCoreService } from "@shared/aws.ts";

export const useCloudFrontService = () => useCoreService(CloudFrontClient, createCloudFrontService);
