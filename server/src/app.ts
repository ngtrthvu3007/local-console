import path from "node:path";
import express from "express";
import { createProxyMiddleware } from "http-proxy-middleware";
import { ElastiCacheClient } from "@aws-sdk/client-elasticache";
import { MqClient } from "@aws-sdk/client-mq";
import { awsClient, SECURITY_HEADERS } from "@localconsole/core/shared";
import type { Config } from "./config.ts";
import {
  HTTP_BAD_GATEWAY,
  HTTP_NOT_FOUND,
  NOT_FOUND_ERROR_CODE,
  ROUTES,
  SPA_INDEX_FILE,
} from "./constants.ts";
import { mcpRouter } from "./mcp/index.ts";
import { createServices } from "./mcp/services.ts";
import { errorHandler } from "./middleware/error.ts";
import { localOnly } from "./middleware/localOnly.ts";
import { healthRouter } from "./routes/health.ts";
import { createRabbitConnector } from "./routes/rabbitmq/client.ts";
import { rabbitRouter } from "./routes/rabbitmq/router.ts";
import { createRedisConnector } from "./routes/redis/client.ts";
import { redisRouter } from "./routes/redis/router.ts";
import { byRequestRegion } from "./region.ts";

export function createApp(config: Config) {
  const app = express();
  app.disable("x-powered-by");

  app.use((_request, response, next) => {
    response.set(SECURITY_HEADERS);
    next();
  });

  // Health goes before localOnly: Floci calls health via the container name, not localhost
  app.use(healthRouter(config.AWS_ENDPOINT_URL, config.CONSOLE_VERSION));
  app.use([ROUTES.apiPrefix, ROUTES.awsProxy, ROUTES.mcp], localOnly);
  app.get(ROUTES.config, (_request, response) => {
    response.json({
      region: config.AWS_REGION,
      flociPublicUrl: config.FLOCI_PUBLIC_URL,
      flociInternalUrl: config.AWS_ENDPOINT_URL,
      version: config.CONSOLE_VERSION,
    });
  });

  // Must come before any body parser so the body reaches Floci untouched
  app.use(
    ROUTES.awsProxy,
    createProxyMiddleware({ target: config.AWS_ENDPOINT_URL, changeOrigin: true }),
  );
  app.use(
    ROUTES.ai,
    createProxyMiddleware({
      target: config.AI_SERVICE_URL,
      changeOrigin: true,
      on: {
        // localOnly has checked it, and the AI service refuses every request that has one
        proxyReq: (request) => request.removeHeader("origin"),
        // The default handler answers 500 when Docker can't find the name "ai"
        error: (_error, _request, response) => {
          if (!("writeHead" in response) || response.headersSent) return response.destroy();
          response.writeHead(HTTP_BAD_GATEWAY).end();
        },
      },
    }),
  );

  // The server only uses the AWS API to look up Redis cluster and RabbitMQ broker addresses
  const awsOptions = (region: string) => ({ region, endpoint: config.AWS_ENDPOINT_URL });

  const withRedisFor = byRequestRegion(
    (region) =>
      createRedisConnector(
        awsClient(ElastiCacheClient, awsOptions(region)),
        config.AWS_ENDPOINT_URL,
      ),
    config.AWS_REGION,
  );
  app.use(ROUTES.redis, redisRouter(withRedisFor));

  const callRabbitFor = byRequestRegion(
    (region) =>
      createRabbitConnector(awsClient(MqClient, awsOptions(region)), config.AWS_ENDPOINT_URL),
    config.AWS_REGION,
  );
  app.use(ROUTES.rabbitmq, rabbitRouter(callRabbitFor));
  // Must come after the /aws proxy: MCP's express.json is mounted on /mcp only
  app.use(mcpRouter(createServices(config), config.CONSOLE_VERSION));

  app.use(ROUTES.apiPrefix, (_request, response) => {
    response
      .status(HTTP_NOT_FOUND)
      .json({ code: NOT_FOUND_ERROR_CODE, message: "Unknown API route" });
  });
  app.use(errorHandler);

  if (config.STATIC_DIR) {
    const directory = path.resolve(config.STATIC_DIR);
    const indexFile = path.join(directory, SPA_INDEX_FILE);
    app.use(express.static(directory));
    app.get(ROUTES.spaFallback, (_request, response) => response.sendFile(indexFile));
  }

  return app;
}
