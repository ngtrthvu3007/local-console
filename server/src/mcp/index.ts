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
import {
  GROUP_SEPARATOR,
  MCP_QUERY,
  MCP_SERVER_NAME,
  MCP_SERVER_VERSION,
  QUERY_TRUE,
} from "./constants.ts";
import { McpQueryError, selectTools, type ToolFilter } from "./registry.ts";
import type { Services } from "./services.ts";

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
export function mcpRouter(services: Services): Router {
  const router = Router();

  router.all(
    ROUTES.mcp,
    express.json({ limit: DEFAULT_MAX_REQUEST_BODY_SIZE }),
    async (request, response) => {
      let tools;
      try {
        tools = selectTools(parseMcpQuery(request.query));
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

      const origin = `${request.protocol}://${request.get("host")}`;
      const context = { services, consoleUrl: (path: string) => `${origin}${path}` };
      const handler = createMcpHandler(() => {
        const server = new McpServer({ name: MCP_SERVER_NAME, version: MCP_SERVER_VERSION });
        for (const tool of tools) tool.register(server, context);
        return server;
      });

      await toNodeHandler(handler)(request, response, request.body);
    },
  );

  return router;
}
