import { ALL_GROUPS, DEFAULT_GROUPS, RESET_GROUP } from "./constants.ts";
import type { McpTool, ToolGroup } from "./tool.ts";
import { FLOCI_TOOLS, RESET_TOOLS } from "./tools/floci.ts";
import { LAMBDA_TOOLS } from "./tools/lambda.ts";
import { LOGS_TOOLS } from "./tools/logs.ts";
import { S3_TOOLS } from "./tools/s3.ts";
import { SES_TOOLS } from "./tools/ses.ts";
import { SNS_TOOLS } from "./tools/sns.ts";
import { SSM_TOOLS } from "./tools/ssm.ts";
import { STEPFUNCTIONS_TOOLS } from "./tools/stepfunctions.ts";
import { SQS_TOOLS } from "./tools/sqs.ts";

/** Adding a service = one file in tools/ + one line here + a client in createServices. */
const TOOL_GROUPS: ToolGroup[] = [
  FLOCI_TOOLS,
  RESET_TOOLS,
  SQS_TOOLS,
  SES_TOOLS,
  S3_TOOLS,
  LAMBDA_TOOLS,
  SNS_TOOLS,
  SSM_TOOLS,
  LOGS_TOOLS,
  STEPFUNCTIONS_TOOLS,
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
