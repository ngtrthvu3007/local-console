import { RESET_GROUP } from "./constants.ts";
import type { McpTool, ToolGroup } from "./tool.ts";
import { FLOCI_TOOLS, RESET_TOOLS } from "./tools/floci.ts";
import { S3_TOOLS } from "./tools/s3.ts";
import { SES_TOOLS } from "./tools/ses.ts";
import { SQS_TOOLS } from "./tools/sqs.ts";

/** Adding a service = one file in tools/ + one line here + a client in createServices. */
const TOOL_GROUPS: ToolGroup[] = [FLOCI_TOOLS, RESET_TOOLS, SQS_TOOLS, SES_TOOLS, S3_TOOLS];

export class McpQueryError extends Error {}

export interface ToolFilter {
  /** Absent = every group except reset. */
  services?: string[];
  readOnly: boolean;
}

/** Fails on an unknown id instead of ignoring it: a typo like "sqs,sse" would hide the SES tools with no explanation. */
export function selectTools({ services, readOnly }: ToolFilter) {
  const ids = TOOL_GROUPS.map((group) => group.id);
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
