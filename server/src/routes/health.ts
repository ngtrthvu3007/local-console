import { Router } from "express";
import { FLOCI_ENDPOINTS } from "@localconsole/core/shared";
import { isLocalHost } from "../middleware/localOnly.ts";
import { CONSOLE_NAME, HEALTH_TIMEOUT_MS, ROUTES } from "../constants.ts";

const NO_RESPONSE = "No response";

type NetworkError = Error & { cause?: Error & { code?: string } };

// localhost (IPv4 + IPv6) yields an AggregateError with an empty message, only a code
const reasonOf = (error: NetworkError) =>
  error.cause?.message || error.cause?.code || error.message || NO_RESPONSE;

export function healthRouter(endpoint: string, version: string): Router {
  const router = Router();
  const consoleInfo = { name: CONSOLE_NAME, version };
  router.get(ROUTES.health, async (request, response) => {
    const details = isLocalHost(request);
    try {
      const flociResponse = await fetch(new URL(FLOCI_ENDPOINTS.health, endpoint), {
        signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS),
      });
      if (!flociResponse.ok) throw new Error(`Floci responded with HTTP ${flociResponse.status}`);
      response.json({ status: "ok", ...(details && { endpoint, console: consoleInfo }) });
    } catch (error) {
      response.json({
        status: "unavailable",
        ...(details && { endpoint, console: consoleInfo, error: reasonOf(error as NetworkError) }),
      });
    }
  });
  return router;
}
