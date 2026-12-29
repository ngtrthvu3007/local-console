import { describe, expect, it } from "vitest";
import { CFN_API_TYPES } from "#services/apigateway/constants.ts";
import { API_VERSIONS, apigatewayRoutes } from "#services/apigateway/paths.ts";
import { API_TABS, appsyncRoutes } from "#services/appsync/paths.ts";
import { NESTED_STACK_TYPE } from "#services/cloudformation/constants.ts";
import { cloudformationRoutes } from "#services/cloudformation/paths.ts";
import {
  resourceHref,
  rulePhysicalId,
  stackNameOfArn,
} from "#services/cloudformation/resourceLinks.ts";
import { cloudfrontRoutes } from "#services/cloudfront/paths.ts";
import { cognitoRoutes } from "#services/cognito/paths.ts";
import { docdbRoutes } from "#services/docdb/paths.ts";
import { dynamodbRoutes } from "#services/dynamodb/paths.ts";
import { ec2Routes } from "#services/ec2/paths.ts";
import { ecsRoutes } from "#services/ecs/paths.ts";
import { elasticacheRoutes } from "#services/elasticache/paths.ts";
import { DEFAULT_BUS_NAME } from "#services/eventbridge/constants.ts";
import { eventbridgeRoutes } from "#services/eventbridge/paths.ts";
import { kinesisRoutes } from "#services/kinesis/paths.ts";
import { kmsRoutes } from "#services/kms/paths.ts";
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
import { stepfunctionsRoutes } from "#services/stepfunctions/paths.ts";

const VECTOR_BUCKET_ARN = "arn:aws:s3vectors:us-east-1:000000000000:bucket/demo";
const APPSYNC_ARN = "arn:aws:appsync:ap-southeast-1:000000000000:apis/a1";
const SECRET_ARN = "arn:aws:secretsmanager:ap-southeast-1:000000000000:secret:app/db-AbC123";

describe("stackNameOfArn", () => {
  it("reads the stack name from a stack ARN", () => {
    expect(stackNameOfArn("arn:aws:cloudformation:r:000000000000:stack/Child/uuid-1")).toBe(
      "Child",
    );
    expect(stackNameOfArn("arn:aws:cloudformation:r:000000000000:stack/Child")).toBe("Child");
  });

  it("returns the value itself when it is not an ARN", () => {
    expect(stackNameOfArn("Child")).toBe("Child");
  });
});

describe("resourceHref", () => {
  it.each([
    ["AWS::S3::Bucket", "photos", s3Routes.bucket("photos")],
    ["AWS::CloudFront::Distribution", "E2ABC", cloudfrontRoutes.distribution("E2ABC")],
    ["AWS::AppSync::GraphQLApi", "a1", appsyncRoutes.api("a1")],
    ["AWS::AppSync::GraphQLSchema", "a1GraphQLSchema", appsyncRoutes.api("a1")],
    [
      "AWS::AppSync::DataSource",
      `${APPSYNC_ARN}/datasources/todos`,
      appsyncRoutes.api("a1", API_TABS.dataSources),
    ],
    [
      "AWS::AppSync::Resolver",
      `${APPSYNC_ARN}/types/Query/resolvers/getTodo`,
      appsyncRoutes.resolver("a1", "Query", "getTodo"),
    ],
    [
      "AWS::AppSync::FunctionConfiguration",
      `${APPSYNC_ARN}/functions/f1`,
      appsyncRoutes.function("a1", "f1"),
    ],
    ["AWS::Lambda::Function", "my-fn", lambdaRoutes.function("my-fn")],
    [
      "AWS::Lambda::Url",
      "arn:aws:lambda:r:000000000000:function:my-fn",
      lambdaRoutes.function("my-fn"),
    ],
    ["AWS::Logs::LogGroup", "/aws/lambda/fn", logsRoutes.group("/aws/lambda/fn")],
    ["AWS::DynamoDB::Table", "orders", dynamodbRoutes.table("orders")],
    ["AWS::SQS::Queue", "http://localhost:4566/000000000000/orders", sqsRoutes.queue("orders")],
    ["AWS::EC2::Instance", "i-0abc", ec2Routes.instance("i-0abc")],
    ["AWS::Events::Rule", "orders", eventbridgeRoutes.rule(DEFAULT_BUS_NAME, "orders")],
    ["AWS::Events::Rule", "app-bus|orders", eventbridgeRoutes.rule("app-bus", "orders")],
    ["AWS::DocDB::DBCluster", "docs", docdbRoutes.cluster("docs")],
    ["AWS::AmazonMQ::Broker", "b-1234", mqRoutes.broker("b-1234")],
    ["AWS::ECS::Cluster", "app", ecsRoutes.cluster("app")],
    ["AWS::ECS::Service", "arn:aws:ecs:r:0:service/app/api", ecsRoutes.service("app", "api")],
    [
      "AWS::ECS::TaskDefinition",
      "arn:aws:ecs:r:000000000000:task-definition/migrate:2",
      ecsRoutes.revision("migrate", 2),
    ],
    ["AWS::ECS::TaskDefinition", "migrate", ecsRoutes.revision("migrate")],
    ["AWS::ElastiCache::CacheCluster", "cache-1", elasticacheRoutes.cluster("cache-1")],
    ["AWS::RDS::DBInstance", "db-1", rdsRoutes.database("db-1")],
    [
      NESTED_STACK_TYPE,
      "arn:aws:cloudformation:r:000000000000:stack/Child/uuid",
      cloudformationRoutes.stack("Child"),
    ],
    ["AWS::SNS::Topic", "arn:aws:sns:r:000000000000:topic-a", snsRoutes.topic("topic-a")],
    [
      "AWS::SNS::Subscription",
      "arn:aws:sns:r:000000000000:topic-a:1234-uuid",
      snsRoutes.topic("topic-a"),
    ],
    ["AWS::SNS::Subscription", "topic-a", snsRoutes.topic("topic-a")],
    ["AWS::SES::EmailIdentity", "a@b.com", sesRoutes.identities],
    ["AWS::Cognito::UserPool", "ap-southeast-1_abc", cognitoRoutes.pool("ap-southeast-1_abc")],
    ["AWS::SecretsManager::Secret", SECRET_ARN, secretsRoutes.secretOfArn(SECRET_ARN)],
    ["AWS::SSM::Parameter", "/app/db-host", ssmRoutes.parameter("/app/db-host")],
    ["AWS::KMS::Key", "k1", kmsRoutes.key("k1")],
    ["AWS::Kinesis::Stream", "clicks", kinesisRoutes.stream("clicks")],
    ["AWS::S3Vectors::VectorBucket", VECTOR_BUCKET_ARN, s3vectorsRoutes.bucket("demo")],
    [
      "AWS::S3Vectors::Index",
      `${VECTOR_BUCKET_ARN}/index/kb.v1`,
      s3vectorsRoutes.index("demo", "kb.v1"),
    ],
    ["AWS::KMS::Alias", "alias/app", kmsRoutes.key("alias/app")],
    ["AWS::Events::EventBus", "bus-1", eventbridgeRoutes.rules("bus-1")],
    [CFN_API_TYPES.v1, "a1", apigatewayRoutes.api(API_VERSIONS.rest, "a1")],
    [CFN_API_TYPES.v2, "b2", apigatewayRoutes.api(API_VERSIONS.v2, "b2")],
    [
      "AWS::StepFunctions::StateMachine",
      "arn:aws:states:r:000000000000:stateMachine:flow",
      stepfunctionsRoutes.stateMachine("flow"),
    ],
  ])("links %s %j", (type, physicalId, href) => {
    expect(resourceHref(type, physicalId)).toBe(href);
  });

  it.each([
    ["AWS::AppSync::GraphQLSchema", "a1"],
    ["AWS::AppSync::DataSource", "todos"],
    ["AWS::AppSync::Resolver", `${APPSYNC_ARN}/types/Query`],
    ["AWS::AppSync::Resolver", `${APPSYNC_ARN}/types/Query/resolvers`],
    ["AWS::AppSync::FunctionConfiguration", `${APPSYNC_ARN}/functions`],
    ["AWS::ECS::Service", "api"],
    ["AWS::IAM::Role", "role"],
  ])("leaves %s %j without a link", (type, physicalId) => {
    expect(resourceHref(type, physicalId)).toBeUndefined();
  });

  it("gives a rule the physical ID CloudFormation gives it, on any bus", () => {
    expect(rulePhysicalId(DEFAULT_BUS_NAME, "orders")).toBe("orders");
    expect(rulePhysicalId("shop", "orders")).toBe("shop|orders");
    expect(resourceHref("AWS::Events::Rule", rulePhysicalId("shop", "orders"))).toBe(
      eventbridgeRoutes.rule("shop", "orders"),
    );
  });
});
