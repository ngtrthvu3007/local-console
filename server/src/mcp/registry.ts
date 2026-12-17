import { ALL_GROUPS, DEFAULT_GROUPS, RESET_GROUP } from "./constants.ts";
import type { McpTool, ToolGroup } from "./tool.ts";
import { APIGATEWAY_TOOLS } from "./tools/apigateway.ts";
import { APPSYNC_TOOLS } from "./tools/appsync.ts";
import { CLOUDFORMATION_TOOLS } from "./tools/cloudformation.ts";
import { CLOUDFRONT_TOOLS } from "./tools/cloudfront.ts";
import { COGNITO_TOOLS } from "./tools/cognito.ts";
import { DOCDB_TOOLS } from "./tools/docdb.ts";
import { DYNAMODB_TOOLS } from "./tools/dynamodb.ts";
import { EC2_TOOLS } from "./tools/ec2.ts";
import { ECS_TOOLS } from "./tools/ecs.ts";
import { ELASTICACHE_TOOLS } from "./tools/elasticache.ts";
import { EVENTBRIDGE_TOOLS } from "./tools/eventbridge.ts";
import { FLOCI_TOOLS, RESET_TOOLS } from "./tools/floci.ts";
import { KINESIS_TOOLS } from "./tools/kinesis.ts";
import { KMS_TOOLS } from "./tools/kms.ts";
import { LAMBDA_TOOLS } from "./tools/lambda.ts";
import { LOGS_TOOLS } from "./tools/logs.ts";
import { MQ_TOOLS } from "./tools/mq.ts";
import { RDS_TOOLS } from "./tools/rds.ts";
import { S3_TOOLS } from "./tools/s3.ts";
import { SECRETSMANAGER_TOOLS } from "./tools/secretsmanager.ts";
import { SES_TOOLS } from "./tools/ses.ts";
import { SNS_TOOLS } from "./tools/sns.ts";
import { SSM_TOOLS } from "./tools/ssm.ts";
import { STEPFUNCTIONS_TOOLS } from "./tools/stepfunctions.ts";
import { SQS_TOOLS } from "./tools/sqs.ts";
import { TERRAFORM_TOOLS } from "./tools/terraform.ts";

/** Adding a service = one file in tools/ + one line here + a client in createServices. */
const TOOL_GROUPS: ToolGroup[] = [
  FLOCI_TOOLS,
  RESET_TOOLS,
  SQS_TOOLS,
  SES_TOOLS,
  S3_TOOLS,
  LAMBDA_TOOLS,
  SNS_TOOLS,
  DYNAMODB_TOOLS,
  SSM_TOOLS,
  LOGS_TOOLS,
  STEPFUNCTIONS_TOOLS,
  DOCDB_TOOLS,
  RDS_TOOLS,
  KINESIS_TOOLS,
  KMS_TOOLS,
  CLOUDFORMATION_TOOLS,
  SECRETSMANAGER_TOOLS,
  TERRAFORM_TOOLS,
  EC2_TOOLS,
  EVENTBRIDGE_TOOLS,
  APIGATEWAY_TOOLS,
  COGNITO_TOOLS,
  ECS_TOOLS,
  ELASTICACHE_TOOLS,
  CLOUDFRONT_TOOLS,
  APPSYNC_TOOLS,
  MQ_TOOLS,
];

export class McpQueryError extends Error {}

export interface ToolFilter {
  /** Absent = DEFAULT_GROUPS. */
  services?: string[];
  readOnly: boolean;
}

function isSelected(id: string, services?: string[]) {
  if (!services) return DEFAULT_GROUPS.includes(id);
  if (services.includes(id)) return true;
  return services.includes(ALL_GROUPS) && id !== RESET_GROUP;
}

/** Fails on an unknown id instead of ignoring it: a typo like "sqs,sse" would hide the SES tools with no explanation. */
export function unavailableToolMessage(name: string, { services, readOnly }: ToolFilter) {
  const group = TOOL_GROUPS.find((candidate) => candidate.tools.some((tool) => tool.name === name));
  if (!group) return undefined;
  if (!isSelected(group.id, services))
    return `Tool ${name} is in the ${group.id} group, which this MCP URL doesn't turn on. Add ${group.id} to ?services= in the MCP URL${group.id === RESET_GROUP ? "" : `, or use ?services=${ALL_GROUPS}`}.`;
  const tool = group.tools.find((candidate) => candidate.name === name);
  if (readOnly && !tool?.annotations.readOnlyHint)
    return `Tool ${name} changes data, and this MCP URL has read_only=true. Remove read_only=true from the MCP URL to use it.`;
  return undefined;
}

export function selectTools({ services, readOnly }: ToolFilter) {
  const ids = TOOL_GROUPS.map((group) => group.id);
  const unknown = (services ?? []).filter((id) => id !== ALL_GROUPS && !ids.includes(id));
  if (unknown.length)
    throw new McpQueryError(
      `Unknown service group: ${unknown.join(", ")}. Valid groups: ${[...ids, ALL_GROUPS].join(", ")}.`,
    );

  return TOOL_GROUPS.filter((group) => isSelected(group.id, services))
    .flatMap((group) => group.tools)
    .filter((tool: McpTool) => !readOnly || tool.annotations.readOnlyHint);
}
