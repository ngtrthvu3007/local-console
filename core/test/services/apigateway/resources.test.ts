import { describe, expect, it, vi } from "vitest";
import { APIGatewayClient } from "@aws-sdk/client-api-gateway";
import { ApiGatewayV2Client } from "@aws-sdk/client-apigatewayv2";
import {
  GREEDY_LEAF_REASON,
  HAS_CHILDREN_REASON,
  MISSING_AUTHORIZER,
  resourceNotFoundMessage,
} from "#services/apigateway/constants.ts";
import {
  createResource,
  deleteResource,
  saveMethod,
} from "#services/apigateway/operations/resources.ts";
import type { MethodValues } from "#services/apigateway/schemas.ts";

const REGION = "us-east-1";
const RESOURCES = [
  { id: "root", path: "/" },
  { id: "items", path: "/items", parentId: "root", pathPart: "items" },
  { id: "item", path: "/items/{id}", parentId: "items", pathPart: "{id}" },
  { id: "proxy", path: "/{proxy+}", parentId: "root", pathPart: "{proxy+}" },
];

function client(authorizers: object[] = []) {
  const v1 = new APIGatewayClient({ region: REGION });
  const sent: string[] = [];
  const replies: Record<string, object> = {
    GetResourcesCommand: { items: RESOURCES },
    GetAuthorizersCommand: { items: authorizers },
    CreateResourceCommand: { id: "new", path: "/items/new" },
  };
  vi.spyOn(v1, "send").mockImplementation(((command: { constructor: { name: string } }) => {
    sent.push(command.constructor.name);
    return Promise.resolve(replies[command.constructor.name] ?? {});
  }) as never);
  return { v1, v2: new ApiGatewayV2Client({ region: REGION }), region: REGION, sent };
}

const METHOD: MethodValues = {
  httpMethod: "GET",
  integration: "lambda",
  functionArn: "arn:aws:lambda:us-east-1:000000000000:function:f",
  grant: false,
  url: "",
  authorization: "NONE",
};

describe("createResource", () => {
  it("returns the id and path of the new resource", async () => {
    await expect(createResource(client(), "a1", "items", "new")).resolves.toEqual({
      id: "new",
      path: "/items/new",
    });
  });

  it("refuses a parent that isn't there", async () => {
    const gateway = client();
    await expect(createResource(gateway, "a1", "nope", "x")).rejects.toThrow(
      resourceNotFoundMessage("nope"),
    );
    expect(gateway.sent).not.toContain("CreateResourceCommand");
  });

  it("refuses a child under a greedy path variable", async () => {
    const gateway = client();
    await expect(createResource(gateway, "a1", "proxy", "child")).rejects.toThrow(
      GREEDY_LEAF_REASON,
    );
    expect(gateway.sent).not.toContain("CreateResourceCommand");
  });
});

describe("deleteResource", () => {
  it("refuses a resource that has children", async () => {
    const gateway = client();
    await expect(deleteResource(gateway, "a1", "items")).rejects.toThrow(HAS_CHILDREN_REASON);
    expect(gateway.sent).not.toContain("DeleteResourceCommand");
  });

  it("refuses a resource that isn't there", async () => {
    await expect(deleteResource(client(), "a1", "nope")).rejects.toThrow(
      resourceNotFoundMessage("nope"),
    );
  });

  it("deletes a leaf", async () => {
    const gateway = client();
    await deleteResource(gateway, "a1", "item");
    expect(gateway.sent).toContain("DeleteResourceCommand");
  });
});

describe("saveMethod", () => {
  it("stops when the authorizer no longer exists", async () => {
    const gateway = client();
    await expect(
      saveMethod(gateway, "a1", "items", { ...METHOD, authorization: "gone" }),
    ).rejects.toThrow(MISSING_AUTHORIZER);
    expect(gateway.sent).not.toContain("PutMethodCommand");
  });

  it("updates an existing method instead of putting it again", async () => {
    const gateway = client();
    await saveMethod(gateway, "a1", "items", METHOD, {});
    expect(gateway.sent).toContain("UpdateMethodCommand");
    expect(gateway.sent).not.toContain("PutMethodCommand");
  });

  const PROXY = {
    httpMethod: "GET",
    methodIntegration: {
      type: "HTTP_PROXY" as const,
      httpMethod: "POST",
      uri: "http://app/{proxy}",
      requestParameters: { "integration.request.path.proxy": "method.request.path.proxy" },
    },
  };
  const proxyValues = { ...METHOD, integration: "http" as const, functionArn: "" };

  it("doesn't rewrite the integration when only the authorization changes", async () => {
    const gateway = client();
    const values = { ...proxyValues, url: "http://app/{proxy}", authorization: "AWS_IAM" };
    await saveMethod(gateway, "a1", "proxy", values, PROXY);

    expect(gateway.sent).toContain("UpdateMethodCommand");
    expect(gateway.sent).not.toContain("PutIntegrationCommand");
  });

  it("keeps the backend method and path mapping when the URL changes", async () => {
    const gateway = client();
    await saveMethod(gateway, "a1", "proxy", { ...proxyValues, url: "http://new/{proxy}" }, PROXY);

    expect(gateway.v1.send).toHaveBeenLastCalledWith(
      expect.objectContaining({
        input: expect.objectContaining({
          uri: "http://new/{proxy}",
          integrationHttpMethod: "POST",
          requestParameters: PROXY.methodIntegration.requestParameters,
        }),
      }),
    );
  });

  it("leaves an IaC integration alone", async () => {
    const gateway = client();
    await saveMethod(gateway, "a1", "items", { ...METHOD, integration: "other" });
    expect(gateway.sent).not.toContain("PutIntegrationCommand");
  });
});
