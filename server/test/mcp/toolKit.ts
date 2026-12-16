import type { McpServer } from "@modelcontextprotocol/server";
import type { ToolContext, ToolGroup } from "../../src/mcp/tool.ts";

export interface ToolResult {
  isError?: boolean;
  content: { text: string }[];
  structuredContent?: Record<string, any>;
}

type Hint = "readOnlyHint" | "destructiveHint" | "idempotentHint";

export function toolKit(group: ToolGroup) {
  const tool = (name: string) => group.tools.find((candidate) => candidate.name === name)!;
  const namesWith = (hint: Hint) =>
    group.tools.filter((candidate) => candidate.annotations[hint]).map((item) => item.name);
  const messagesOf = (name: string, input: unknown) =>
    tool(name)
      .inputSchema.safeParse(input)
      .error?.issues.map((issue) => issue.message);

  const handlerOf = (name: string, services: object) => {
    let callback: (input: unknown) => Promise<ToolResult>;
    const server = {
      registerTool: (_name: string, _config: unknown, handler: typeof callback) => {
        callback = handler;
      },
    } as unknown as McpServer;
    const context = { services, consoleUrl: (path: string) => path } as unknown as ToolContext;
    const found = tool(name);
    found.register(server, context);

    return (input: unknown) => callback(found.inputSchema.parse(input));
  };

  const run = (name: string, input: unknown, services: object) => handlerOf(name, services)(input);

  return { tool, namesWith, messagesOf, handlerOf, run };
}
