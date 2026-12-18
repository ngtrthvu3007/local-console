import express, { Router, type Request } from "express";
import { toNodeHandler } from "@modelcontextprotocol/node";
import {
  createMcpHandler,
  DEFAULT_MAX_REQUEST_BODY_SIZE,
  INVALID_PARAMS,
  JSONRPC_VERSION,
  McpServer,
} from "@modelcontextprotocol/server";
import { HTTP_BAD_REQUEST, ROUTES } from "../constants.ts";
import { GROUP_SEPARATOR, MCP_QUERY, MCP_SERVER_NAME, QUERY_TRUE } from "./constants.ts";
import {
  mcpInstructions,
  McpQueryError,
  selectTools,
  type ToolFilter,
  unavailableToolMessage,
} from "./registry.ts";
import type { Services } from "./services.ts";

const TOOLS_CALL_METHOD = "tools/call";

function parseMcpQuery(query: Request["query"]): ToolFilter {
  const services = query[MCP_QUERY.services];

  return {
    services:
      typeof services === "string"
        ? services
            .split(GROUP_SEPARATOR)
            .map((id) => id.trim())
            .filter(Boolean)
        : undefined,
    readOnly: query[MCP_QUERY.readOnly] === QUERY_TRUE,
  };
}

// Stateless: each request builds a new McpServer with only the tools the URL selects. createMcpHandler
// serves both 2026-07-28 and 2025 protocol clients (GET / DELETE of an old session get 405)
export function mcpRouter(services: Services, version: string): Router {
  const router = Router();

  router.all(
    ROUTES.mcp,
    express.json({ limit: DEFAULT_MAX_REQUEST_BODY_SIZE }),
    async (request, response) => {
      let tools;
      const filter = parseMcpQuery(request.query);
      try {
        tools = selectTools(filter);
      } catch (error) {
        if (!(error instanceof McpQueryError)) throw error;
        // If the SDK factory throws, the client only gets "Internal server error": check first to keep the message
        response.status(HTTP_BAD_REQUEST).json({
          jsonrpc: JSONRPC_VERSION,
          id: request.body?.id ?? null,
          error: { code: INVALID_PARAMS, message: error.message },
        });
        return;
      }

      const unavailable =
        request.body?.method === TOOLS_CALL_METHOD
          ? unavailableToolMessage(String(request.body.params?.name), filter)
          : undefined;
      if (unavailable) {
        response.json({
          jsonrpc: JSONRPC_VERSION,
          id: request.body.id ?? null,
          error: { code: INVALID_PARAMS, message: unavailable },
        });
        return;
      }

      const instructions = mcpInstructions(filter);
      const origin = `${request.protocol}://${request.get("host")}`;
      const context = { services, consoleUrl: (path: string) => `${origin}${path}` };
      const handler = createMcpHandler(() => {
        const server = new McpServer({ name: MCP_SERVER_NAME, version }, { instructions });
        for (const tool of tools) tool.register(server, context);
        return server;
      });

      await toNodeHandler(handler)(request, response, request.body);
    },
  );

  return router;
}
