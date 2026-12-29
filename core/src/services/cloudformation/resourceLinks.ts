import { CFN_API_TYPES } from "#services/apigateway/constants.ts";
import { NESTED_STACK_TYPE } from "#services/cloudformation/constants.ts";
import { API_VERSIONS, apigatewayRoutes } from "#services/apigateway/paths.ts";
import { ARN_SEPARATOR, lastArnPart } from "#shared/utils/arn.ts";
import { API_TABS, appsyncRoutes } from "#services/appsync/paths.ts";
import { cloudfrontRoutes } from "#services/cloudfront/paths.ts";
import { cognitoRoutes } from "#services/cognito/paths.ts";
import { DEFAULT_BUS_NAME } from "#services/eventbridge/constants.ts";
import { eventbridgeRoutes } from "#services/eventbridge/paths.ts";
import { docdbRoutes } from "#services/docdb/paths.ts";
import { dynamodbRoutes } from "#services/dynamodb/paths.ts";
import { ec2Routes } from "#services/ec2/paths.ts";
import { serviceRefOf, taskDefinitionRefOf } from "#services/ecs/arns.ts";
import { ecsRoutes } from "#services/ecs/paths.ts";
import { elasticacheRoutes } from "#services/elasticache/paths.ts";
import { kinesisRoutes } from "#services/kinesis/paths.ts";
import { kmsRoutes } from "#services/kms/paths.ts";
import { functionNameOfArn } from "#services/lambda/helpers.ts";
import { lambdaRoutes } from "#services/lambda/paths.ts";
import { logsRoutes } from "#services/logs/paths.ts";
import { mqRoutes } from "#services/mq/paths.ts";
import { rdsRoutes } from "#services/rds/paths.ts";
import { s3Routes } from "#services/s3/paths.ts";
import { s3vectorsRoutes } from "#services/s3vectors/paths.ts";
import { secretsRoutes } from "#services/secretsmanager/paths.ts";
import { sesRoutes } from "#services/ses/paths.ts";
import { snsRoutes } from "#services/sns/paths.ts";
import { sqsRoutes } from "#services/sqs/paths.ts";
import { ssmRoutes } from "#services/ssm/paths.ts";
import { queueNameOfUrl } from "#services/sqs/queues.ts";
import { stepfunctionsRoutes } from "#services/stepfunctions/paths.ts";
import { cloudformationRoutes } from "./paths.ts";

const ARN_PATH_SEPARATOR = "/";
const STACK_ARN_NAME_INDEX = 1;
// AppSync ARNs: "…:apis/<apiId>/types/<type>/resolvers/<field>", "…/datasources/<name>", "…/functions/<id>"
const appsyncArnParts = (arn: string) => lastArnPart(arn).split(ARN_PATH_SEPARATOR);
const GRAPHQL_SCHEMA_SUFFIX = "GraphQLSchema";

function appsyncDataSourceHref(arn: string) {
  const [, apiId] = appsyncArnParts(arn);
  return apiId ? appsyncRoutes.api(apiId, API_TABS.dataSources) : undefined;
}

function appsyncResolverHref(arn: string) {
  const [, apiId, , typeName, , fieldName] = appsyncArnParts(arn);
  return apiId && typeName && fieldName
    ? appsyncRoutes.resolver(apiId, typeName, fieldName)
    : undefined;
}

function appsyncFunctionHref(arn: string) {
  const [, apiId, , functionId] = appsyncArnParts(arn);
  return apiId && functionId ? appsyncRoutes.function(apiId, functionId) : undefined;
}

// S3 Vectors ARNs: "…:bucket/<bucket>", "…:bucket/<bucket>/index/<index>"
function s3vectorsHref(arn: string) {
  const [, bucket, , index] = lastArnPart(arn).split(ARN_PATH_SEPARATOR);
  if (!bucket) return undefined;
  return index ? s3vectorsRoutes.index(bucket, index) : s3vectorsRoutes.bucket(bucket);
}

// A subscription ARN is the topic ARN + ":<uuid>"
const topicNameOfSubscriptionArn = (arn: string) => arn.split(ARN_SEPARATOR).at(-2) ?? arn;
export const stackNameOfArn = (arn: string) =>
  lastArnPart(arn).split(ARN_PATH_SEPARATOR)[STACK_ARN_NAME_INDEX] ?? arn;

export function childStackOf(
  event: { ResourceType?: string; PhysicalResourceId?: string },
  stack: string,
) {
  if (event.ResourceType !== NESTED_STACK_TYPE || !event.PhysicalResourceId) return undefined;
  const child = stackNameOfArn(event.PhysicalResourceId);
  return child === stack ? undefined : child;
}

// A rule's physical ID is its name on the default bus, or "<bus>|<name>" on another bus
const RULE_ID_SEPARATOR = "|";
export const rulePhysicalId = (bus: string, name: string) =>
  bus === DEFAULT_BUS_NAME ? name : `${bus}${RULE_ID_SEPARATOR}${name}`;
function ruleHref(id: string) {
  const [bus, rule] = id.includes(RULE_ID_SEPARATOR)
    ? id.split(RULE_ID_SEPARATOR)
    : [DEFAULT_BUS_NAME, id];
  return bus && rule ? eventbridgeRoutes.rule(bus, rule) : undefined;
}
const LINK_BUILDERS: Record<string, (physicalId: string) => string | undefined> = {
  "AWS::S3::Bucket": (id) => s3Routes.bucket(id),
  "AWS::S3Vectors::VectorBucket": s3vectorsHref,
  "AWS::S3Vectors::Index": s3vectorsHref,
  "AWS::CloudFront::Distribution": (id) => cloudfrontRoutes.distribution(id),
  "AWS::AppSync::GraphQLApi": (id) => appsyncRoutes.api(id),
  "AWS::AppSync::GraphQLSchema": (id) =>
    id.endsWith(GRAPHQL_SCHEMA_SUFFIX)
      ? appsyncRoutes.api(id.slice(0, -GRAPHQL_SCHEMA_SUFFIX.length))
      : undefined,
  "AWS::AppSync::DataSource": appsyncDataSourceHref,
  "AWS::AppSync::Resolver": appsyncResolverHref,
  "AWS::AppSync::FunctionConfiguration": appsyncFunctionHref,
  "AWS::Lambda::Function": (id) => lambdaRoutes.function(id),
  "AWS::Lambda::Url": (id) => lambdaRoutes.function(functionNameOfArn(id)),
  "AWS::Logs::LogGroup": (id) => logsRoutes.group(id),
  "AWS::DynamoDB::Table": (id) => dynamodbRoutes.table(id),
  "AWS::SQS::Queue": (id) => sqsRoutes.queue(queueNameOfUrl(id)),
  "AWS::EC2::Instance": (id) => ec2Routes.instance(id),
  "AWS::ECS::Cluster": (name) => ecsRoutes.cluster(name),
  "AWS::ECS::Service": (arn) => {
    const ref = serviceRefOf(arn);
    return ref && ecsRoutes.service(ref.cluster, ref.service);
  },
  "AWS::ECS::TaskDefinition": (arn) => {
    const { family, revision } = taskDefinitionRefOf(arn);
    return ecsRoutes.revision(family, revision);
  },
  "AWS::ElastiCache::CacheCluster": (id) => elasticacheRoutes.cluster(id),
  "AWS::RDS::DBInstance": (id) => rdsRoutes.database(id),
  "AWS::CloudFormation::Stack": (id) => cloudformationRoutes.stack(stackNameOfArn(id)),
  "AWS::SNS::Topic": (id) => snsRoutes.topic(lastArnPart(id)),
  "AWS::SNS::Subscription": (id) => snsRoutes.topic(topicNameOfSubscriptionArn(id)),
  "AWS::SES::EmailIdentity": () => sesRoutes.identities,
  "AWS::Cognito::UserPool": (id) => cognitoRoutes.pool(id),
  "AWS::SecretsManager::Secret": (id) => secretsRoutes.secretOfArn(id),
  "AWS::SSM::Parameter": (id) => ssmRoutes.parameter(id),
  "AWS::KMS::Key": (id) => kmsRoutes.key(id),
  "AWS::Kinesis::Stream": (name) => kinesisRoutes.stream(name),
  "AWS::KMS::Alias": (name) => kmsRoutes.key(name),
  "AWS::Events::EventBus": (id) => eventbridgeRoutes.rules(id),
  "AWS::Events::Rule": ruleHref,
  "AWS::DocDB::DBCluster": (id) => docdbRoutes.cluster(id),
  "AWS::AmazonMQ::Broker": (id) => mqRoutes.broker(id),
  [CFN_API_TYPES.v1]: (id) => apigatewayRoutes.api(API_VERSIONS.rest, id),
  [CFN_API_TYPES.v2]: (id) => apigatewayRoutes.api(API_VERSIONS.v2, id),
  "AWS::StepFunctions::StateMachine": (id) => stepfunctionsRoutes.stateMachine(lastArnPart(id)),
};

export const resourceHref = (type: string, physicalId: string): string | undefined =>
  LINK_BUILDERS[type]?.(physicalId);
