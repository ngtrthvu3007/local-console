import { useMemo } from "react";
import { SQSClient } from "@aws-sdk/client-sqs";
import { createSqsService } from "@localconsole/core/sqs";
import { proxyEndpoint, useAwsClient } from "@shared/aws.ts";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { useLambdaService } from "../../lambda/hooks/useLambdaService.ts";

export function useSqsService() {
  // With a custom endpoint the SDK doesn't take the host from QueueUrl (localhost:4566), so calls still go via /aws
  const sqs = useAwsClient(SQSClient);
  const lambda = useLambdaService();
  const { region } = useLoadedConfig();

  return useMemo(
    () => createSqsService(sqs, { lambda, flociUrl: proxyEndpoint(), region }),
    [sqs, lambda, region],
  );
}
