import { describe, expect, it, vi } from "vitest";
import { APIGatewayClient } from "@aws-sdk/client-api-gateway";
import { ApiGatewayV2Client } from "@aws-sdk/client-apigatewayv2";
import { API_TYPES } from "#services/apigateway/apis.ts";
import { CONNECT_ONLY_AUTHORIZER, TWO_WAY_LOCKED } from "#services/apigateway/constants.ts";
import { createRoute, deleteRoute, updateRoute } from "#services/apigateway/operations/routes.ts";
import type { RouteRow } from "#services/apigateway/routeRows.ts";
import type { RouteValues } from "#services/apigateway/schemas.ts";

const REGION = "us-east-1";
const OLD_ARN = "arn:aws:lambda:us-east-1:000000000000:function:old";
const NEW_ARN = "arn:aws:lambda:us-east-1:000000000000:function:new";
const ROUTE = { RouteId: "r1", RouteKey: "GET /a", Target: "integrations/i1" };
const SHARING = { RouteId: "r2", RouteKey: "GET /b", Target: "integrations/i1" };
const INVOCATION_URI = `arn:aws:apigateway:us-east-1:lambda:path/2015-03-31/functions/${OLD_ARN}/invocations`;
const LAMBDA_INTEGRATION = { IntegrationType: "AWS_PROXY", IntegrationUri: OLD_ARN };

function client(routesAfter: object[], integration: object = LAMBDA_INTEGRATION, failing?: string) {
  const v2 = new ApiGatewayV2Client({ region: REGION });
  const sent: { name: string; input: Record<string, unknown> }[] = [];
  const replies: Record<string, object> = {
    GetRouteCommand: ROUTE,
    GetRoutesCommand: { Items: routesAfter },
    GetIntegrationCommand: { IntegrationId: "i1", ...integration },
    CreateIntegrationCommand: { IntegrationId: "i2" },
    CreateRouteCommand: { RouteId: "r9" },
  };
  vi.spyOn(v2, "send").mockImplementation(((command: {
    constructor: { name: string };
    input: Record<string, unknown>;
  }) => {
    sent.push({ name: command.constructor.name, input: command.input });
    if (command.constructor.name === failing) return Promise.reject(new Error("boom"));
    return Promise.resolve(replies[command.constructor.name] ?? {});
  }) as never);
  return {
    v1: new APIGatewayClient({ region: REGION }),
    v2,
    region: REGION,
    names: () => sent.map(({ name }) => name),
    sent,
  };
}

const values = (functionArn: string): RouteValues => ({
  routeKey: "GET /a",
  integration: "lambda",
  functionArn,
  grant: false,
  url: "",
  authorization: "NONE",
  twoWay: false,
});
const CURRENT: RouteRow = {
  id: "r1",
  key: "GET /a",
  authorizationType: "NONE",
  integrationId: "i1",
  twoWay: false,
};

describe("updateRoute", () => {
  it("edits the integration in place when only this route uses it", async () => {
    const { names, ...gateway } = client([ROUTE]);
    await updateRoute(gateway, "a1", API_TYPES.http, CURRENT, values(NEW_ARN));
    expect(names()).toContain("UpdateIntegrationCommand");
    expect(names()).not.toContain("CreateIntegrationCommand");
  });

  it("gives the route a new integration when another route shares it", async () => {
    const { names, sent, ...gateway } = client([ROUTE, SHARING]);
    await updateRoute(gateway, "a1", API_TYPES.http, CURRENT, values(NEW_ARN));
    expect(names()).toContain("CreateIntegrationCommand");
    expect(names()).not.toContain("UpdateIntegrationCommand");
    expect(sent.find(({ name }) => name === "UpdateRouteCommand")?.input.Target).toBe(
      "integrations/i2",
    );
  });

  it("leaves a shared integration alone when the target doesn't change", async () => {
    const { names, ...gateway } = client([ROUTE, SHARING]);
    await updateRoute(gateway, "a1", API_TYPES.http, CURRENT, values(OLD_ARN));
    expect(names()).not.toContain("CreateIntegrationCommand");
    expect(names()).not.toContain("UpdateIntegrationCommand");
  });

  // Terraform / CDK WebSocket APIs use an invocation URI: still the same function
  it("leaves an integration that points at the same function through an invocation URI", async () => {
    const { names, ...gateway } = client([ROUTE], {
      IntegrationType: "AWS_PROXY",
      IntegrationUri: INVOCATION_URI,
      PayloadFormatVersion: "1.0",
    });
    await updateRoute(gateway, "a1", API_TYPES.http, CURRENT, values(OLD_ARN));
    expect(names()).not.toContain("UpdateIntegrationCommand");
    expect(names()).not.toContain("CreateIntegrationCommand");
  });

  it("keeps the payload format of an integration it edits in place", async () => {
    const { sent, ...gateway } = client([ROUTE], {
      ...LAMBDA_INTEGRATION,
      PayloadFormatVersion: "1.0",
    });
    await updateRoute(gateway, "a1", API_TYPES.http, CURRENT, values(NEW_ARN));
    const update = sent.find(({ name }) => name === "UpdateIntegrationCommand")?.input;
    expect(update).toMatchObject({ IntegrationUri: NEW_ARN });
    expect(update).not.toHaveProperty("PayloadFormatVersion");
  });
});

describe("createRoute", () => {
  it("deletes the integration it made when the route can't be created", async () => {
    const { names, ...gateway } = client([], LAMBDA_INTEGRATION, "CreateRouteCommand");
    await expect(createRoute(gateway, "a1", API_TYPES.http, values(NEW_ARN))).rejects.toThrow(
      "boom",
    );
    expect(names()).toContain("DeleteIntegrationCommand");
  });
});

describe("WebSocket routes", () => {
  const socket = (routeKey: string, extra: Partial<RouteValues> = {}): RouteValues => ({
    ...values(NEW_ARN),
    routeKey,
    ...extra,
  });

  it("returns the id of the new route", async () => {
    const gateway = client([]);
    await expect(createRoute(gateway, "a1", API_TYPES.websocket, socket("$default"))).resolves.toBe(
      "r9",
    );
  });

  it("takes an authorizer only on $connect", async () => {
    const { names, ...gateway } = client([]);
    await expect(
      createRoute(
        gateway,
        "a1",
        API_TYPES.websocket,
        socket("$disconnect", { authorization: "x1" }),
      ),
    ).rejects.toThrow(CONNECT_ONLY_AUTHORIZER);
    expect(names()).not.toContain("CreateIntegrationCommand");
  });

  it("never replies from $connect, even when asked", async () => {
    const { names, ...gateway } = client([]);
    await createRoute(gateway, "a1", API_TYPES.websocket, socket("$connect", { twoWay: true }));
    expect(names()).not.toContain("CreateRouteResponseCommand");
  });

  it("keeps a two-way route two-way", async () => {
    const { names, ...gateway } = client([]);
    await expect(
      updateRoute(
        gateway,
        "a1",
        API_TYPES.websocket,
        { ...CURRENT, twoWay: true },
        socket("GET /a", { twoWay: false }),
      ),
    ).rejects.toThrow(TWO_WAY_LOCKED);
    expect(names()).not.toContain("UpdateRouteCommand");
  });
});

describe("deleteRoute", () => {
  it("deletes an integration no route uses any more", async () => {
    const { names, ...gateway } = client([]);
    await deleteRoute(gateway, "a1", "r1");
    expect(names()).toEqual(
      expect.arrayContaining(["DeleteRouteCommand", "DeleteIntegrationCommand"]),
    );
  });

  it("keeps an integration another route still uses", async () => {
    const { names, ...gateway } = client([SHARING]);
    await deleteRoute(gateway, "a1", "r1");
    expect(names()).toContain("DeleteRouteCommand");
    expect(names()).not.toContain("DeleteIntegrationCommand");
  });
});
