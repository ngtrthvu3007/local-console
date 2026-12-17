import { describe, expect, it, vi } from "vitest";
import { APIGatewayClient } from "@aws-sdk/client-api-gateway";
import { ApiGatewayV2Client } from "@aws-sdk/client-apigatewayv2";
import { authorizerUsers, deleteAuthorizer } from "#services/apigateway/operations/authorizers.ts";

const REST_API = { version: "v1", apiId: "r1" } as const;
const HTTP_API = { version: "v2", apiId: "h1" } as const;

function clients({ resources = [], routes = [] }: { resources?: unknown[]; routes?: unknown[] }) {
  const v1 = new APIGatewayClient({ region: "us-east-1" });
  const v2 = new ApiGatewayV2Client({ region: "us-east-1" });
  const sent: string[] = [];
  const reply = async (command: { constructor: { name: string } }) => {
    sent.push(command.constructor.name);
    if (command.constructor.name === "GetResourcesCommand") return { items: resources };
    if (command.constructor.name === "GetRoutesCommand") return { Items: routes };
    return {};
  };
  vi.spyOn(v1, "send").mockImplementation(reply as never);
  vi.spyOn(v2, "send").mockImplementation(reply as never);
  return { v1, v2, region: "us-east-1", sent };
}

describe("authorizerUsers", () => {
  it("names the REST methods that use each authorizer", async () => {
    const gateway = clients({
      resources: [
        { path: "/", resourceMethods: { GET: { httpMethod: "GET", authorizerId: "a1" } } },
        {
          path: "/items",
          resourceMethods: {
            GET: { httpMethod: "GET", authorizerId: "a1" },
            POST: { httpMethod: "POST" },
          },
        },
      ],
    });

    await expect(authorizerUsers(gateway, REST_API)).resolves.toEqual({
      a1: ["GET /", "GET /items"],
    });
  });

  it("names the HTTP and WebSocket routes that use each authorizer", async () => {
    const gateway = clients({
      routes: [
        { RouteKey: "GET /items", AuthorizerId: "a2" },
        { RouteKey: "$connect", AuthorizerId: "a3" },
        { RouteKey: "$default" },
      ],
    });

    await expect(authorizerUsers(gateway, HTTP_API)).resolves.toEqual({
      a2: ["GET /items"],
      a3: ["$connect"],
    });
  });
});

describe("deleteAuthorizer", () => {
  it("refuses an authorizer a method still uses, without deleting it", async () => {
    const { sent, ...gateway } = clients({
      resources: [
        { path: "/items", resourceMethods: { GET: { httpMethod: "GET", authorizerId: "a1" } } },
      ],
    });

    await expect(deleteAuthorizer(gateway, REST_API, "a1")).rejects.toThrow("Used by GET /items.");
    expect(sent).not.toContain("DeleteAuthorizerCommand");
  });

  it("deletes an authorizer nothing uses", async () => {
    const { sent, ...gateway } = clients({ routes: [{ RouteKey: "GET /items" }] });

    await deleteAuthorizer(gateway, HTTP_API, "a2");

    expect(sent).toContain("DeleteAuthorizerCommand");
  });
});
