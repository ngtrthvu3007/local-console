import { APIGatewayClient, paginateGetRestApis } from "@aws-sdk/client-api-gateway";
import { ApiGatewayV2Client, GetApisCommand } from "@aws-sdk/client-apigatewayv2";
import { AppSyncClient, paginateListGraphqlApis } from "@aws-sdk/client-appsync";
import { CloudFormationClient, paginateListStacks } from "@aws-sdk/client-cloudformation";
import { CloudFrontClient, paginateListDistributions } from "@aws-sdk/client-cloudfront";
import { CloudWatchLogsClient, paginateDescribeLogGroups } from "@aws-sdk/client-cloudwatch-logs";
import {
  CognitoIdentityProviderClient,
  paginateListUserPools,
} from "@aws-sdk/client-cognito-identity-provider";
import { DynamoDBClient, paginateListTables } from "@aws-sdk/client-dynamodb";
import { EC2Client, paginateDescribeInstances } from "@aws-sdk/client-ec2";
import { ECSClient, paginateListClusters } from "@aws-sdk/client-ecs";
import { ElastiCacheClient } from "@aws-sdk/client-elasticache";
import { EventBridgeClient, ListRulesCommand } from "@aws-sdk/client-eventbridge";
import { KinesisClient, paginateListStreams } from "@aws-sdk/client-kinesis";
import { KMSClient, paginateListAliases } from "@aws-sdk/client-kms";
import { LambdaClient, paginateListFunctions } from "@aws-sdk/client-lambda";
import { MqClient, paginateListBrokers } from "@aws-sdk/client-mq";
import {
  RDSClient,
  paginateDescribeDBClusters,
  paginateDescribeDBInstances,
} from "@aws-sdk/client-rds";
import { ListBucketsCommand, S3Client } from "@aws-sdk/client-s3";
import { SecretsManagerClient, paginateListSecrets } from "@aws-sdk/client-secrets-manager";
import { SFNClient, paginateListStateMachines } from "@aws-sdk/client-sfn";
import { SNSClient, paginateListTopics } from "@aws-sdk/client-sns";
import { SQSClient, paginateListQueues } from "@aws-sdk/client-sqs";
import { SSMClient, paginateDescribeParameters } from "@aws-sdk/client-ssm";
import {
  AWS_TEST_CREDENTIALS,
  allPages,
  awsClient,
  collectPages,
  fetchJson,
  lastArnPart,
  type AwsClientConfig,
} from "@localconsole/core/shared";
import {
  API_TYPES,
  APIGATEWAY_SERVICE_ID,
  CFN_API_TYPES,
  WEBSOCKET_PROTOCOL,
} from "@localconsole/core/apigateway";
import { APPSYNC_SERVICE_ID } from "@localconsole/core/appsync";
import {
  CLOUDFORMATION_SERVICE_ID,
  DELETE_COMPLETE_STATUS,
  resourceHref,
} from "@localconsole/core/cloudformation";
import { CLOUDFRONT_SERVICE_ID } from "@localconsole/core/cloudfront";
import { COGNITO_SERVICE_ID, LIST_POOLS_PAGE_SIZE } from "@localconsole/core/cognito";
import { DOCDB_SERVICE_ID, ENGINE_FILTER } from "@localconsole/core/docdb";
import { DYNAMODB_SERVICE_ID } from "@localconsole/core/dynamodb";
import { EC2_SERVICE_ID, nameTag } from "@localconsole/core/ec2";
import { ECS_SERVICE_ID } from "@localconsole/core/ecs";
import { ELASTICACHE_SERVICE_ID, createElastiCacheService } from "@localconsole/core/elasticache";
import { DEFAULT_BUS_NAME, EVENTBRIDGE_SERVICE_ID } from "@localconsole/core/eventbridge";
import { KINESIS_SERVICE_ID } from "@localconsole/core/kinesis";
import { AWS_ALIAS_PREFIX, KMS_SERVICE_ID } from "@localconsole/core/kms";
import { LAMBDA_SERVICE_ID } from "@localconsole/core/lambda";
import { LOGS_SERVICE_ID } from "@localconsole/core/logs";
import { MQ_SERVICE_ID, mqRoutes } from "@localconsole/core/mq";
import { RDS_SERVICE_ID, isSupportedEngine } from "@localconsole/core/rds";
import { S3_CLIENT_OPTIONS, S3_SERVICE_ID } from "@localconsole/core/s3";
import { SECRETS_SERVICE_ID } from "@localconsole/core/secretsmanager";
import { SNS_SERVICE_ID } from "@localconsole/core/sns";
import { SQS_SERVICE_ID, queueNameOfUrl } from "@localconsole/core/sqs";
import { SSM_SERVICE_ID } from "@localconsole/core/ssm";
import { STEPFUNCTIONS_SERVICE_ID } from "@localconsole/core/stepfunctions";
import type { Queue } from "@server/routes/rabbitmq/contract.ts";
import { BROKER_AUTH_AREA, BROKER_AUTH_PREFIX } from "../services/mq/credentials.ts";
import { rabbitUrl } from "../services/mq/hooks/useRabbit.ts";
import { proxyEndpoint } from "./aws.ts";
import { regionHeader } from "./hooks/useRegion.ts";
import type { FoundResource, ResourceLister } from "./resourceSearch.ts";
import { readStorage } from "./storage.ts";

const RABBIT_QUEUE_KIND = "RabbitMQ queue";
const RABBIT_QUEUES_PATH = "queues";

type Row = { id?: string; name?: string };

const client = <T>(Client: new (config: AwsClientConfig) => T, region: string) =>
  awsClient(Client, { region, endpoint: proxyEndpoint() });

const sameIdAndName = (value?: string): Row => ({ id: value, name: value });

/** Rows without a page in the console (no id, unknown type) are dropped. */
function found(serviceId: string, type: string, kind: string, rows: readonly Row[]) {
  return rows.flatMap(({ id, name }): FoundResource[] => {
    const href = id ? resourceHref(type, id) : undefined;
    return href && name ? [{ serviceId, name, kind, href }] : [];
  });
}

const lister = (
  serviceId: string,
  type: string,
  kind: string,
  rowsOf: (region: string) => Promise<readonly Row[]>,
): ResourceLister => ({
  serviceId,
  list: async (region) => found(serviceId, type, kind, await rowsOf(region)),
});

export const isCustomerAlias = (aliasName: string) => !aliasName.startsWith(AWS_ALIAS_PREFIX);

async function apiRows(region: string) {
  const [rest, v2] = await Promise.all([
    collectPages(
      paginateGetRestApis({ client: client(APIGatewayClient, region) }, {}),
      (page) => page.items,
    ),
    allPages(async (nextToken) => {
      const page = await client(ApiGatewayV2Client, region).send(
        new GetApisCommand({ NextToken: nextToken }),
      );
      return { items: page.Items ?? [], nextToken: page.NextToken };
    }),
  ]);

  return [
    ...found(
      APIGATEWAY_SERVICE_ID,
      CFN_API_TYPES.v1,
      `${API_TYPES.rest} API`,
      rest.map((api) => ({ id: api.id, name: api.name })),
    ),
    ...v2.flatMap((api) =>
      found(
        APIGATEWAY_SERVICE_ID,
        CFN_API_TYPES.v2,
        `${api.ProtocolType === WEBSOCKET_PROTOCOL ? API_TYPES.websocket : API_TYPES.http} API`,
        [{ id: api.ApiId, name: api.Name }],
      ),
    ),
  ];
}

export const RESOURCE_LISTERS: ResourceLister[] = [
  lister(S3_SERVICE_ID, "AWS::S3::Bucket", "Bucket", async (region) => {
    const s3 = new S3Client({
      region,
      credentials: AWS_TEST_CREDENTIALS,
      ...S3_CLIENT_OPTIONS,
      endpoint: proxyEndpoint(),
    });
    return ((await s3.send(new ListBucketsCommand({}))).Buckets ?? []).map((bucket) =>
      sameIdAndName(bucket.Name),
    );
  }),
  lister(SQS_SERVICE_ID, "AWS::SQS::Queue", "Queue", async (region) =>
    (
      await collectPages(
        paginateListQueues({ client: client(SQSClient, region) }, {}),
        (page) => page.QueueUrls,
      )
    ).map((url) => ({ id: url, name: queueNameOfUrl(url) })),
  ),
  lister(SNS_SERVICE_ID, "AWS::SNS::Topic", "Topic", async (region) =>
    (
      await collectPages(
        paginateListTopics({ client: client(SNSClient, region) }, {}),
        (page) => page.Topics,
      )
    ).map(({ TopicArn }) => ({ id: TopicArn, name: TopicArn && lastArnPart(TopicArn) })),
  ),
  lister(LAMBDA_SERVICE_ID, "AWS::Lambda::Function", "Function", async (region) =>
    (
      await collectPages(
        paginateListFunctions({ client: client(LambdaClient, region) }, {}),
        (page) => page.Functions,
      )
    ).map((fn) => sameIdAndName(fn.FunctionName)),
  ),
  lister(DYNAMODB_SERVICE_ID, "AWS::DynamoDB::Table", "Table", async (region) =>
    (
      await collectPages(
        paginateListTables({ client: client(DynamoDBClient, region) }, {}),
        (page) => page.TableNames,
      )
    ).map(sameIdAndName),
  ),
  lister(SECRETS_SERVICE_ID, "AWS::SecretsManager::Secret", "Secret", async (region) =>
    (
      await collectPages(
        paginateListSecrets({ client: client(SecretsManagerClient, region) }, {}),
        (page) => page.SecretList,
      )
    ).map((secret) => ({ id: secret.ARN, name: secret.Name })),
  ),
  lister(SSM_SERVICE_ID, "AWS::SSM::Parameter", "Parameter", async (region) =>
    (
      await collectPages(
        paginateDescribeParameters({ client: client(SSMClient, region) }, {}),
        (page) => page.Parameters,
      )
    ).map((parameter) => sameIdAndName(parameter.Name)),
  ),
  lister(
    STEPFUNCTIONS_SERVICE_ID,
    "AWS::StepFunctions::StateMachine",
    "State machine",
    async (region) =>
      (
        await collectPages(
          paginateListStateMachines({ client: client(SFNClient, region) }, {}),
          (page) => page.stateMachines,
        )
      ).map((machine) => ({ id: machine.stateMachineArn, name: machine.name })),
  ),
  lister(KINESIS_SERVICE_ID, "AWS::Kinesis::Stream", "Stream", async (region) =>
    (
      await collectPages(
        paginateListStreams({ client: client(KinesisClient, region) }, {}),
        (page) => page.StreamNames,
      )
    ).map(sameIdAndName),
  ),
  lister(KMS_SERVICE_ID, "AWS::KMS::Alias", "Alias", async (region) =>
    (
      await collectPages(
        paginateListAliases({ client: client(KMSClient, region) }, {}),
        (page) => page.Aliases,
      )
    )
      .flatMap(({ AliasName }) => (AliasName && isCustomerAlias(AliasName) ? [AliasName] : []))
      .map(sameIdAndName),
  ),
  lister(LOGS_SERVICE_ID, "AWS::Logs::LogGroup", "Log group", async (region) =>
    (
      await collectPages(
        paginateDescribeLogGroups({ client: client(CloudWatchLogsClient, region) }, {}),
        (page) => page.logGroups,
      )
    ).map((group) => sameIdAndName(group.logGroupName)),
  ),
  lister(EVENTBRIDGE_SERVICE_ID, "AWS::Events::Rule", "Rule", async (region) =>
    (
      await allPages(async (nextToken) => {
        const page = await client(EventBridgeClient, region).send(
          new ListRulesCommand({ EventBusName: DEFAULT_BUS_NAME, NextToken: nextToken }),
        );
        return { items: page.Rules ?? [], nextToken: page.NextToken };
      })
    ).map((rule) => sameIdAndName(rule.Name)),
  ),
  lister(COGNITO_SERVICE_ID, "AWS::Cognito::UserPool", "User pool", async (region) =>
    (
      await collectPages(
        paginateListUserPools(
          { client: client(CognitoIdentityProviderClient, region) },
          { MaxResults: LIST_POOLS_PAGE_SIZE },
        ),
        (page) => page.UserPools,
      )
    ).map((pool) => ({ id: pool.Id, name: pool.Name })),
  ),
  { serviceId: APIGATEWAY_SERVICE_ID, list: apiRows },
  lister(CLOUDFORMATION_SERVICE_ID, "AWS::CloudFormation::Stack", "Stack", async (region) =>
    (
      await collectPages(
        paginateListStacks({ client: client(CloudFormationClient, region) }, {}),
        (page) => page.StackSummaries,
      )
    )
      .filter((stack) => stack.StackStatus !== DELETE_COMPLETE_STATUS)
      .map((stack) => sameIdAndName(stack.StackName)),
  ),
  lister(ECS_SERVICE_ID, "AWS::ECS::Cluster", "Cluster", async (region) =>
    (
      await collectPages(
        paginateListClusters({ client: client(ECSClient, region) }, {}),
        (page) => page.clusterArns,
      )
    ).map((arn) => sameIdAndName(lastArnPart(arn))),
  ),
  lister(RDS_SERVICE_ID, "AWS::RDS::DBInstance", "DB instance", async (region) =>
    (
      await collectPages(
        paginateDescribeDBInstances({ client: client(RDSClient, region) }, {}),
        (page) => page.DBInstances,
      )
    )
      .filter((database) => isSupportedEngine(database.Engine))
      .map((database) => sameIdAndName(database.DBInstanceIdentifier)),
  ),
  lister(DOCDB_SERVICE_ID, "AWS::DocDB::DBCluster", "Cluster", async (region) =>
    (
      await collectPages(
        paginateDescribeDBClusters(
          { client: client(RDSClient, region) },
          { Filters: ENGINE_FILTER },
        ),
        (page) => page.DBClusters,
      )
    ).map((cluster) => sameIdAndName(cluster.DBClusterIdentifier)),
  ),
  lister(ELASTICACHE_SERVICE_ID, "AWS::ElastiCache::CacheCluster", "Cluster", async (region) =>
    (await createElastiCacheService(client(ElastiCacheClient, region)).listClusters()).map(
      (cluster) => sameIdAndName(cluster.id),
    ),
  ),
  lister(MQ_SERVICE_ID, "AWS::AmazonMQ::Broker", "Broker", async (region) =>
    (
      await collectPages(
        paginateListBrokers({ client: client(MqClient, region) }, {}),
        (page) => page.BrokerSummaries,
      )
    ).map((broker) => ({ id: broker.BrokerId, name: broker.BrokerName })),
  ),
  lister(APPSYNC_SERVICE_ID, "AWS::AppSync::GraphQLApi", "GraphQL API", async (region) =>
    (
      await collectPages(
        paginateListGraphqlApis({ client: client(AppSyncClient, region) }, {}),
        (page) => page.graphqlApis,
      )
    ).map((api) => ({ id: api.apiId, name: api.name })),
  ),
  lister(CLOUDFRONT_SERVICE_ID, "AWS::CloudFront::Distribution", "Distribution", async (region) =>
    (
      await collectPages(
        paginateListDistributions({ client: client(CloudFrontClient, region) }, {}),
        (page) => page.DistributionList?.Items,
      )
    ).map((distribution) => sameIdAndName(distribution.Id)),
  ),
  lister(EC2_SERVICE_ID, "AWS::EC2::Instance", "Instance", async (region) =>
    (
      await collectPages(
        paginateDescribeInstances({ client: client(EC2Client, region) }, {}),
        (page) => page.Reservations,
      )
    )
      .flatMap((reservation) => reservation.Instances ?? [])
      .map((instance) => ({
        id: instance.InstanceId,
        name: nameTag(instance.Tags) || instance.InstanceId,
      })),
  ),
];

/** Only brokers signed in from this tab: their password lives in sessionStorage, nowhere else. */
export function rabbitQueueListers(brokerKeys: readonly string[]): ResourceLister[] {
  return brokerKeys.map((key) => {
    const brokerId = key.slice(BROKER_AUTH_PREFIX.length);

    return {
      serviceId: MQ_SERVICE_ID,
      list: async () => {
        const authorization = readStorage(key, BROKER_AUTH_AREA) ?? "";
        const queues = await fetchJson<Queue[]>(rabbitUrl(brokerId, RABBIT_QUEUES_PATH), {
          headers: { authorization, ...regionHeader() },
        });
        return queues.map((queue) => ({
          serviceId: MQ_SERVICE_ID,
          name: queue.name,
          kind: RABBIT_QUEUE_KIND,
          href: mqRoutes.broker(brokerId),
        }));
      },
    };
  });
}
