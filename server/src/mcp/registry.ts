import { RESET_GROUP } from "./constants.ts";
import type { McpTool, ToolGroup } from "./tool.ts";
import { FLOCI_TOOLS, RESET_TOOLS } from "./tools/floci.ts";
import { S3_TOOLS } from "./tools/s3.ts";
import { SES_TOOLS } from "./tools/ses.ts";
import { SQS_TOOLS } from "./tools/sqs.ts";

// Adding a service = one file in tools/ + one line here
const TOOL_GROUPS: ToolGroup[] = [FLOCI_TOOLS, RESET_TOOLS, SQS_TOOLS, SES_TOOLS, S3_TOOLS];

export class McpQueryError extends Error {}

export interface ToolFilter {
  services?: string[]; // absent = every group except reset
  readOnly: boolean;
}

export function selectTools({ services, readOnly }: ToolFilter) {
  const ids = TOOL_GROUPS.map((group) => group.id);
  // Fail instead of silently ignoring: a typo like "sqs,sse" would hide the SES tools with no explanation
  const unknown = (services ?? []).filter((id) => !ids.includes(id));
  if (unknown.length)
    throw new McpQueryError(
      `Unknown service group: ${unknown.join(", ")}. Valid groups: ${ids.join(", ")}.`,
    );

  return TOOL_GROUPS.filter((group) =>
    services ? services.includes(group.id) : group.id !== RESET_GROUP,
  )
    .flatMap((group) => group.tools)
    .filter((tool: McpTool) => !readOnly || tool.annotations.readOnlyHint);
}
