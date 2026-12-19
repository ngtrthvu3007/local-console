import {
  BASE_FLOCI_VERSION,
  FLOCI_SERVICE_RUNNING,
  TESTED_FLOCI_VERSION,
} from "@localconsole/core/shared";
import { z } from "zod";
import { HEALTH_TIMEOUT_MS } from "../../constants.ts";
import {
  CONSOLE_HOME_PATH,
  FLOCI_GROUP,
  FLOCI_SERVICE_OF_GROUP,
  RESET_GROUP,
} from "../constants.ts";
import { ok } from "../result.ts";
import { defineTool, DESTROYS, READ_ONLY, type ToolGroup } from "../tool.ts";

export const FLOCI_TOOLS: ToolGroup = {
  id: FLOCI_GROUP,
  tools: [
    defineTool({
      name: "floci_read_status",
      description:
        "Shows whether Floci is running, its version with the oldest supported (baseVersion) and newest tested (testedVersion) Floci versions, the region these tools work in and the number of running services; groups gives the Floci service state behind each MCP tool group. Use it first when other tools fail.",
      inputSchema: z.strictObject({}),
      annotations: READ_ONLY,
      handler: async (_input, { services, consoleUrl }) => {
        const info = await services.floci.getInfo({
          signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS),
        });
        const groups = Object.fromEntries(
          Object.entries(FLOCI_SERVICE_OF_GROUP).map(([group, service]) => [
            group,
            info.services[service],
          ]),
        );
        const runningServices = Object.values(info.services).filter(
          (state) => state === FLOCI_SERVICE_RUNNING,
        ).length;

        return ok(
          {
            version: info.version,
            baseVersion: BASE_FLOCI_VERSION,
            testedVersion: TESTED_FLOCI_VERSION,
            region: services.region,
            groups,
            runningServices,
          },
          consoleUrl(CONSOLE_HOME_PATH),
        );
      },
    }),
  ],
};

export const RESET_TOOLS: ToolGroup = {
  id: RESET_GROUP,
  tools: [
    defineTool({
      name: "floci_reset_data",
      description:
        "Deletes all data of every service in Floci (queues, buckets, tables, functions…), like Reset data on the console home page. Use it only when the user asks to start from a clean state.",
      inputSchema: z.strictObject({}),
      annotations: DESTROYS,
      handler: async (_input, { services, consoleUrl }) => {
        await services.floci.resetData();
        return ok({ reset: true }, consoleUrl(CONSOLE_HOME_PATH));
      },
    }),
  ],
};
