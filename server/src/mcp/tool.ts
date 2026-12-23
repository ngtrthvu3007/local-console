import type { CallToolResult, McpServer, ToolAnnotations } from "@modelcontextprotocol/server";
import type { z } from "zod";
import { fail } from "./result.ts";
import type { Services } from "./services.ts";

export interface ToolContext {
  services: Services;
  // Origin comes from the request's Host header, so it stays right when the user changes the port
  consoleUrl: (path: string) => string;
}

export interface McpTool {
  name: string;
  description: string;
  inputSchema: z.ZodType;
  annotations: ToolAnnotations;
  register: (server: McpServer, context: ToolContext) => void;
}

export interface ToolGroup {
  id: string;
  tools: McpTool[];
}

interface ToolDefinition<S extends z.ZodType> extends Omit<McpTool, "inputSchema" | "register"> {
  inputSchema: S;
  handler: (input: z.output<S>, context: ToolContext) => Promise<CallToolResult>;
}

// The SDK validates input against inputSchema before calling the handler; handler errors become isError, not 500
export function defineTool<S extends z.ZodType>({ handler, ...tool }: ToolDefinition<S>): McpTool {
  const inputSchema: z.ZodType = tool.inputSchema;

  return {
    ...tool,
    register: (server, context) =>
      server.registerTool(
        tool.name,
        { description: tool.description, inputSchema, annotations: tool.annotations },
        async (input) => {
          try {
            // The SDK already parsed input with this inputSchema, so it is S's output
            return await handler(input as z.output<S>, context);
          } catch (error) {
            return fail(error);
          }
        },
      ),
  };
}

export const READ_ONLY: ToolAnnotations = { readOnlyHint: true };
export const CREATES: ToolAnnotations = { readOnlyHint: false, destructiveHint: false };
export const UPDATES: ToolAnnotations = { ...CREATES, idempotentHint: true };
export const DESTROYS: ToolAnnotations = { readOnlyHint: false, destructiveHint: true };
