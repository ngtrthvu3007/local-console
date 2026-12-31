import type { McpServer } from "@modelcontextprotocol/server";
import { expect } from "vitest";
import { z } from "zod";
import type { ToolContext, ToolGroup } from "../../src/mcp/tool.ts";

export interface ToolResult {
  isError?: boolean;
  content: { text: string }[];
  structuredContent?: Record<string, any>;
}

type Hint = "readOnlyHint" | "destructiveHint" | "idempotentHint";

export function toolKit(group: ToolGroup) {
  const tool = (name: string) => group.tools.find((candidate) => candidate.name === name)!;
  const inputSchemaJson = (name: string) =>
    JSON.stringify(z.toJSONSchema(tool(name).inputSchema, { io: "input" }));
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

  return { tool, inputSchemaJson, namesWith, messagesOf, handlerOf, run };
}

export async function dataOf(result: Promise<ToolResult>) {
  const { isError, content, structuredContent } = await result;
  expect(isError, content[0].text).toBeFalsy();
  const { consoleUrl: _consoleUrl, ...data } = structuredContent ?? {};
  return data;
}

export async function errorTextOf(result: Promise<ToolResult>) {
  const { isError, content } = await result;
  expect(isError).toBe(true);
  return content[0].text;
}

export const failsWith = async (result: Promise<ToolResult>, message: string) =>
  expect(await errorTextOf(result)).toContain(message);
