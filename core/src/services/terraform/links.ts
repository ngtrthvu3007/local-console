import { CFN_API_TYPES } from "#services/apigateway/constants.ts";
import { resourceHref } from "#services/cloudformation/resourceLinks.ts";

/** Only types whose Terraform `id` is the same physical ID that CloudFormation gives (name, ARN or URL the page builder already reads). */
const CLOUDFORMATION_TYPE_BY_TERRAFORM_TYPE: Record<string, string> = {
  aws_s3_bucket: "AWS::S3::Bucket",
  aws_sqs_queue: "AWS::SQS::Queue",
  aws_sns_topic: "AWS::SNS::Topic",
  aws_lambda_function: "AWS::Lambda::Function",
  aws_dynamodb_table: "AWS::DynamoDB::Table",
  aws_cloudwatch_log_group: "AWS::Logs::LogGroup",
  aws_ssm_parameter: "AWS::SSM::Parameter",
  aws_secretsmanager_secret: "AWS::SecretsManager::Secret",
  aws_kms_key: "AWS::KMS::Key",
  aws_cloudwatch_event_bus: "AWS::Events::EventBus",
  aws_sfn_state_machine: "AWS::StepFunctions::StateMachine",
  aws_cognito_user_pool: "AWS::Cognito::UserPool",
  aws_cloudfront_distribution: "AWS::CloudFront::Distribution",
  aws_appsync_graphql_api: "AWS::AppSync::GraphQLApi",
  aws_api_gateway_rest_api: CFN_API_TYPES.v1,
  aws_apigatewayv2_api: CFN_API_TYPES.v2,
};

export const cloudformationTypeOf = (type: string): string | undefined =>
  CLOUDFORMATION_TYPE_BY_TERRAFORM_TYPE[type];

export const resourceLink = (type: string, id: string): string | undefined => {
  const cloudformationType = cloudformationTypeOf(type);

  return cloudformationType === undefined ? undefined : resourceHref(cloudformationType, id);
};
