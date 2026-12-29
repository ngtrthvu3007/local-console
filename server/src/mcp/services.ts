import { APIGatewayClient } from "@aws-sdk/client-api-gateway";
import { ApiGatewayV2Client } from "@aws-sdk/client-apigatewayv2";
import { AppSyncClient } from "@aws-sdk/client-appsync";
import { CloudFormationClient } from "@aws-sdk/client-cloudformation";
import { CloudFrontClient } from "@aws-sdk/client-cloudfront";
import { CloudWatchLogsClient } from "@aws-sdk/client-cloudwatch-logs";
import { CognitoIdentityProviderClient } from "@aws-sdk/client-cognito-identity-provider";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { EC2Client } from "@aws-sdk/client-ec2";
import { ECSClient } from "@aws-sdk/client-ecs";
import { ElastiCacheClient } from "@aws-sdk/client-elasticache";
import { KinesisClient } from "@aws-sdk/client-kinesis";
import { KMSClient } from "@aws-sdk/client-kms";
import { EventBridgeClient } from "@aws-sdk/client-eventbridge";
import { LambdaClient } from "@aws-sdk/client-lambda";
import { MqClient } from "@aws-sdk/client-mq";
import { RDSClient } from "@aws-sdk/client-rds";
import { S3Client } from "@aws-sdk/client-s3";
import { S3VectorsClient } from "@aws-sdk/client-s3vectors";
import { SchedulerClient } from "@aws-sdk/client-scheduler";
import { SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import { SESv2Client } from "@aws-sdk/client-sesv2";
import { SFNClient } from "@aws-sdk/client-sfn";
import { SSMClient } from "@aws-sdk/client-ssm";
import { SNSClient } from "@aws-sdk/client-sns";
import { SQSClient } from "@aws-sdk/client-sqs";
import { createApiGatewayService } from "@localconsole/core/apigateway";
import { createAppSyncService } from "@localconsole/core/appsync";
import { createCloudFormationService } from "@localconsole/core/cloudformation";
import { createCloudFrontService } from "@localconsole/core/cloudfront";
import { createCognitoService } from "@localconsole/core/cognito";
import { createDocDbService } from "@localconsole/core/docdb";
import { createDynamoDbService } from "@localconsole/core/dynamodb";
import { createEc2Service } from "@localconsole/core/ec2";
import { createEcsService } from "@localconsole/core/ecs";
import { createElastiCacheService } from "@localconsole/core/elasticache";
import { createKinesisService } from "@localconsole/core/kinesis";
import { createKmsService } from "@localconsole/core/kms";
import { createEventBridgeService } from "@localconsole/core/eventbridge";
import { createLambdaService, createLambdaTriggersService } from "@localconsole/core/lambda";
import { createLogsService } from "@localconsole/core/logs";
import { createMqService } from "@localconsole/core/mq";
import { createRdsService } from "@localconsole/core/rds";
import { createS3Service, S3_CLIENT_OPTIONS } from "@localconsole/core/s3";
import { createS3VectorsService } from "@localconsole/core/s3vectors";
import { createSecretsService } from "@localconsole/core/secretsmanager";
import { createSesService } from "@localconsole/core/ses";
import { AWS_TEST_CREDENTIALS, awsClient, createFlociService } from "@localconsole/core/shared";
import { createSnsService } from "@localconsole/core/sns";
import { createSqsService } from "@localconsole/core/sqs";
import { createSsmService } from "@localconsole/core/ssm";
import { createStepFunctionsService } from "@localconsole/core/stepfunctions";
import { createTerraformService } from "@localconsole/core/terraform";
import type { Config } from "../config.ts";
import { createRabbitConnector } from "../routes/rabbitmq/client.ts";
import { createRedisConnector } from "../routes/redis/client.ts";

// Calls Floci directly, not through the /aws proxy, so codeUrl can keep Code.Location on Floci's internal host
export function createServices(config: Config) {
  const region = config.AWS_REGION;
  const options = { region, endpoint: config.AWS_ENDPOINT_URL };
  const flociUrl = config.AWS_ENDPOINT_URL;
  const lambdaClient = awsClient(LambdaClient, options);
  const logs = createLogsService(awsClient(CloudWatchLogsClient, options));
  const secrets = createSecretsService(awsClient(SecretsManagerClient, options));
  const lambda = createLambdaService(lambdaClient, {
    logs,
    secrets,
    codeUrl: (location) => location,
  });
  const s3Options = { region, credentials: AWS_TEST_CREDENTIALS, ...S3_CLIENT_OPTIONS };
  const s3Client = new S3Client({ ...s3Options, endpoint: config.AWS_ENDPOINT_URL });
  const signer = new S3Client({ ...s3Options, endpoint: config.FLOCI_PUBLIC_URL });
  const s3 = createS3Service(s3Client, { signer, region });
  const cognito = createCognitoService(awsClient(CognitoIdentityProviderClient, options));
  const sns = createSnsService(awsClient(SNSClient, options), { flociUrl, region });
  const dynamodb = createDynamoDbService(awsClient(DynamoDBClient, options));
  const stepfunctions = createStepFunctionsService(awsClient(SFNClient, options), { region });
  const eventbridge = createEventBridgeService(
    awsClient(EventBridgeClient, options),
    awsClient(SchedulerClient, options),
  );

  const elastiCacheClient = awsClient(ElastiCacheClient, options);
  const mqClient = awsClient(MqClient, options);
  const rdsClient = awsClient(RDSClient, options);

  const apigateway = createApiGatewayService(awsClient(APIGatewayClient, options), {
    v2: awsClient(ApiGatewayV2Client, options),
    lambda,
    region,
  });

  return {
    region,
    flociUrl,
    flociPublicUrl: config.FLOCI_PUBLIC_URL,
    floci: createFlociService(flociUrl),
    sqs: createSqsService(awsClient(SQSClient, options), { lambda, flociUrl, region }),
    ses: createSesService(awsClient(SESv2Client, options), { flociUrl, region }),
    s3,
    s3vectors: createS3VectorsService(awsClient(S3VectorsClient, options)),
    terraform: createTerraformService(
      new S3Client({ ...s3Options, endpoint: config.AWS_ENDPOINT_URL }),
    ),
    lambda,
    logs,
    cognito,
    sns,
    dynamodb,
    ssm: createSsmService(awsClient(SSMClient, options)),
    stepfunctions,
    docdb: createDocDbService(rdsClient),
    rds: createRdsService(rdsClient),
    kinesis: createKinesisService(awsClient(KinesisClient, options), { lambda }),
    kms: createKmsService(awsClient(KMSClient, options)),
    ec2: createEc2Service(awsClient(EC2Client, options)),
    ecs: createEcsService(awsClient(ECSClient, options), { logs }),
    elasticache: createElastiCacheService(elastiCacheClient),
    redis: createRedisConnector(elastiCacheClient, flociUrl),
    mq: createMqService(mqClient),
    rabbit: createRabbitConnector(mqClient, flociUrl),
    eventbridge,
    apigateway,
    cloudformation: createCloudFormationService(awsClient(CloudFormationClient, options)),
    cloudfront: createCloudFrontService(awsClient(CloudFrontClient, options)),
    appsync: createAppSyncService(awsClient(AppSyncClient, options), { region }),
    secretsmanager: secrets,
    lambdaTriggers: createLambdaTriggersService({
      lambda,
      s3,
      sns,
      eventbridge,
      cognito,
      apigateway,
      secrets,
      stepfunctions,
      dynamodb,
    }),
  };
}

export type Services = ReturnType<typeof createServices>;
