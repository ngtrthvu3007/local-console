import { CloudWatchLogsClient } from "@aws-sdk/client-cloudwatch-logs";
import { LambdaClient } from "@aws-sdk/client-lambda";
import { S3Client } from "@aws-sdk/client-s3";
import { SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import { SESv2Client } from "@aws-sdk/client-sesv2";
import { SQSClient } from "@aws-sdk/client-sqs";
import { createLambdaService } from "@localconsole/core/lambda";
import { createLogsService } from "@localconsole/core/logs";
import { createS3Service, S3_CLIENT_OPTIONS } from "@localconsole/core/s3";
import { createSecretsService } from "@localconsole/core/secretsmanager";
import { createSesService } from "@localconsole/core/ses";
import { AWS_TEST_CREDENTIALS, awsClient, createFlociService } from "@localconsole/core/shared";
import { createSqsService } from "@localconsole/core/sqs";
import type { Config } from "../config.ts";

// Calls Floci directly (AWS_ENDPOINT_URL), not through the /aws proxy like the web UI
export function createServices(config: Config) {
  const options = { region: config.AWS_REGION, endpoint: config.AWS_ENDPOINT_URL };
  const flociUrl = config.AWS_ENDPOINT_URL;
  const lambda = createLambdaService(awsClient(LambdaClient, options), {
    logs: createLogsService(awsClient(CloudWatchLogsClient, options)),
    secrets: createSecretsService(awsClient(SecretsManagerClient, options)),
    // Code.Location points at Floci's internal host, which the server can reach, so keep it as is
    codeUrl: (location) => location,
  });
  // Như useS3 của web: awsClient bỏ mất S3_CLIENT_OPTIONS (path-style, checksum)
  const s3Options = {
    region: config.AWS_REGION,
    credentials: AWS_TEST_CREDENTIALS,
    ...S3_CLIENT_OPTIONS,
  };
  const s3 = new S3Client({ ...s3Options, endpoint: config.AWS_ENDPOINT_URL });
  // URL ký phải mở được từ máy agent nên dùng địa chỉ public của Floci
  const signer = new S3Client({ ...s3Options, endpoint: config.FLOCI_PUBLIC_URL });

  return {
    floci: createFlociService(flociUrl),
    sqs: createSqsService(awsClient(SQSClient, options), {
      lambda,
      flociUrl,
      region: config.AWS_REGION,
    }),
    ses: createSesService(awsClient(SESv2Client, options), {
      flociUrl,
      region: config.AWS_REGION,
    }),
    s3: createS3Service(s3, { signer, region: config.AWS_REGION }),
  };
}

export type Services = ReturnType<typeof createServices>;
