import { describe, expect, it, vi } from "vitest";
import { APIGatewayClient, type Method } from "@aws-sdk/client-api-gateway";
import { ApiGatewayV2Client } from "@aws-sdk/client-apigatewayv2";
import { LambdaClient } from "@aws-sdk/client-lambda";
import { API_TYPES, type AuthorizerRow } from "#services/apigateway/apis.ts";
import { cognitoPoolArn } from "#services/apigateway/authorizers.ts";
import { AUTHORIZER_TYPE_LOCKED, AUTHORIZER_TYPES } from "#services/apigateway/constants.ts";
import { lambdaInvocationUri } from "#services/apigateway/integration.ts";
import { API_VERSIONS } from "#services/apigateway/paths.ts";
import type { ApiValues, AuthorizerValues, MethodValues } from "#services/apigateway/schemas.ts";
import { createApiGatewayService } from "#services/apigateway/service.ts";
import { createLambdaPermissionService } from "#services/lambda/service.ts";

const REGION = "us-east-1";
const FUNCTION_ARN = `arn:aws:lambda:${REGION}:000000000000:function:f`;
const REST_API = { version: API_VERSIONS.rest, apiId: "r1" };

function service(lambdaSend: () => Promise<unknown>) {
  const v1 = new APIGatewayClient({ region: REGION });
  const v2 = new ApiGatewayV2Client({ region: REGION });
  const lambda = new LambdaClient({ region: REGION });
  vi.spyOn(v2, "send").mockImplementation((() => Promise.resolve({ ApiId: "h1" })) as never);
  const v1Spy = vi.spyOn(v1, "send").mockImplementation((() => Promise.resolve({})) as never);
  const lambdaSpy = vi.spyOn(lambda, "send").mockImplementation(lambdaSend as never);
  return {
    apigateway: createApiGatewayService(v1, {
      v2,
      lambda: createLambdaPermissionService(lambda),
      region: REGION,
    }),
    lambdaSpy,
    v1Spy,
  };
}

const HTTP_API: ApiValues = {
  type: API_TYPES.http,
  name: "orders",
  description: "",
  functionArn: FUNCTION_ARN,
  grant: true,
  routeSelection: "",
};

describe("createApi", () => {
  it("reports a failed grant without failing", async () => {
    const { apigateway } = service(() => Promise.reject(new Error("Function not found")));
    await expect(apigateway.createApi(HTTP_API)).resolves.toEqual({
      api: { version: "v2", apiId: "h1" },
      failures: ["Couldn't grant permission: Function not found"],
    });
  });

  it("grants the $default route of a quick-created HTTP API", async () => {
    const { apigateway, lambdaSpy } = service(() => Promise.resolve({}));
    await expect(apigateway.createApi(HTTP_API)).resolves.toMatchObject({ failures: [] });
    expect(lambdaSpy.mock.calls[0][0].input).toMatchObject({
      FunctionName: FUNCTION_ARN,
      SourceArn: `arn:aws:execute-api:${REGION}:000000000000:h1/*/$default`,
    });
  });

  it("skips the grant when the box is off", async () => {
    const { apigateway, lambdaSpy } = service(() => Promise.resolve({}));
    await apigateway.createApi({ ...HTTP_API, grant: false });
    expect(lambdaSpy).not.toHaveBeenCalled();
  });
});

describe("updateAuthorizer", () => {
  const POOL_A = cognitoPoolArn(REGION, `${REGION}_a`);
  const POOL_B = cognitoPoolArn(REGION, `${REGION}_b`);
  const CURRENT: AuthorizerRow = {
    id: "a1",
    name: "users",
    type: AUTHORIZER_TYPES.cognito,
    identitySource: "method.request.header.Authorization",
    providerArns: [POOL_A],
  };
  const VALUES: AuthorizerValues = {
    name: "users",
    type: AUTHORIZER_TYPES.cognito,
    functionArn: "",
    grant: false,
    poolId: `${REGION}_a`,
    issuer: "",
    audience: [],
    identityKind: "header",
    identityNames: ["Authorization"],
  };

  async function sentInput(values: AuthorizerValues) {
    const { apigateway, v1Spy } = service(() => Promise.resolve({}));
    await apigateway.updateAuthorizer(REST_API, API_TYPES.rest, CURRENT, values);
    return v1Spy.mock.calls[0][0].input;
  }
  const poolPatches = (...operations: object[]) => ({
    patchOperations: expect.arrayContaining(operations),
  });

  it("leaves the pool alone when it is unchanged", async () => {
    expect(await sentInput(VALUES)).not.toMatchObject(
      poolPatches(expect.objectContaining({ path: "/providerARNs" })),
    );
  });

  it("adds the new pool and removes the old one", async () => {
    expect(await sentInput({ ...VALUES, poolId: `${REGION}_b` })).toMatchObject(
      poolPatches(
        { op: "add", path: "/providerARNs", value: POOL_B },
        { op: "remove", path: "/providerARNs", value: POOL_A },
      ),
    );
  });
});

describe("saveMethod", () => {
  const VALUES: MethodValues = {
    httpMethod: "GET",
    integration: "lambda",
    functionArn: FUNCTION_ARN,
    grant: true,
    url: "",
    authorization: "NONE",
  };
  const EXISTING: Method = {
    httpMethod: "GET",
    methodIntegration: { type: "AWS_PROXY", uri: lambdaInvocationUri(REGION, FUNCTION_ARN) },
  };
  const RESOURCE = { id: "r1", path: "/items" };

  it("grants a new method", async () => {
    const { apigateway, lambdaSpy } = service(() => Promise.resolve({}));
    await apigateway.saveMethod("a1", RESOURCE, VALUES);
    expect(lambdaSpy).toHaveBeenCalledTimes(1);
  });

  it("skips the grant when the method keeps its function", async () => {
    const { apigateway, lambdaSpy } = service(() => Promise.resolve({}));
    await expect(apigateway.saveMethod("a1", RESOURCE, VALUES, EXISTING)).resolves.toEqual({
      failures: [],
    });
    expect(lambdaSpy).not.toHaveBeenCalled();
  });
});

describe("updateAuthorizer type", () => {
  it("refuses a new type", async () => {
    const { apigateway, v1Spy } = service(() => Promise.resolve({}));
    const current: AuthorizerRow = {
      id: "a1",
      name: "users",
      type: AUTHORIZER_TYPES.cognito,
      identitySource: "method.request.header.Authorization",
    };
    await expect(
      apigateway.updateAuthorizer(REST_API, API_TYPES.rest, current, {
        name: "users",
        type: AUTHORIZER_TYPES.token,
        functionArn: FUNCTION_ARN,
        grant: false,
        poolId: "",
        issuer: "",
        audience: [],
        identityKind: "header",
        identityNames: ["Authorization"],
      }),
    ).rejects.toThrow(AUTHORIZER_TYPE_LOCKED);
    expect(v1Spy).not.toHaveBeenCalled();
  });
});
