import { Fragment } from "react";
import { DEFAULT_GROUPS, MCP_QUERY } from "@server/mcp/constants.ts";

/** Reads `DEFAULT_GROUPS` so the panel says whether the agent already has these tools. */
export function HelpAgentSection({ serviceId, tools }: { serviceId: string; tools: string[] }) {
  const toolList = tools.map((tool, index) => (
    <Fragment key={tool}>
      {index > 0 && ", "}
      <code>{tool}</code>
    </Fragment>
  ));
  return (
    <>
      <h3>Use with your agent</h3>
      {DEFAULT_GROUPS.includes(serviceId) ? (
        <p>On by default: {toolList}…</p>
      ) : (
        <p>
          Add <code>{serviceId}</code> to <code>?{MCP_QUERY.services}=</code> in the MCP URL for{" "}
          {toolList}…
        </p>
      )}
    </>
  );
}
