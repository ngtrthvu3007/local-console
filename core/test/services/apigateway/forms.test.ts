import { describe, expect, it } from "vitest";
import type { Method } from "@aws-sdk/client-api-gateway";
import { API_TYPES, type AuthorizerRow } from "#services/apigateway/apis.ts";
import { cognitoPoolArn } from "#services/apigateway/authorizers.ts";
import { AUTH_NONE } from "#services/apigateway/constants.ts";
import {
  API_FORM_DEFAULTS,
  ROUTE_FORM_DEFAULTS,
  authorizationValue,
  authorizerFormDefaults,
  authorizerFormOf,
  methodFormOf,
  routeFormOf,
} from "#services/apigateway/forms.ts";
import { lambdaInvocationUri } from "#services/apigateway/integration.ts";
import type { RouteRow } from "#services/apigateway/routeRows.ts";
import { apiSchema, routeSchema } from "#services/apigateway/schemas.ts";

const REGION = "us-east-1";
const FUNCTION_ARN = `arn:aws:lambda:${REGION}:000000000000:function:f`;

describe("form defaults", () => {
  it("API defaults pass apiSchema once named", () => {
    expect(apiSchema.safeParse({ ...API_FORM_DEFAULTS, name: "orders" }).success).toBe(true);
  });

  it("route defaults give GET / for an HTTP API", () => {
    const result = routeSchema(API_TYPES.http, []).safeParse({
      ...ROUTE_FORM_DEFAULTS,
      functionArn: FUNCTION_ARN,
    });
    expect(result.data?.routeKey).toBe("GET /");
  });

  it("an authorizer starts with the first type of its API", () => {
    expect(authorizerFormDefaults(API_TYPES.http).type).toBe("REQUEST");
    expect(authorizerFormDefaults(API_TYPES.rest).type).toBe("TOKEN");
  });
});

describe("authorizationValue", () => {
  it("prefers the authorizer, then the type, then NONE", () => {
    expect(authorizationValue("a1", "CUSTOM")).toBe("a1");
    expect(authorizationValue(undefined, "AWS_IAM")).toBe("AWS_IAM");
    expect(authorizationValue()).toBe(AUTH_NONE);
  });
});

describe("methodFormOf", () => {
  it("reads the Lambda function from the invocation URI", () => {
    const method: Method = {
      httpMethod: "GET",
      authorizerId: "a1",
      authorizationType: "CUSTOM",
      methodIntegration: {
        type: "AWS_PROXY",
        uri: lambdaInvocationUri(REGION, FUNCTION_ARN),
      },
    };
    expect(methodFormOf(method)).toMatchObject({
      httpMethod: "GET",
      integration: "lambda",
      functionArn: FUNCTION_ARN,
      authorization: "a1",
    });
  });

  it("marks a MOCK integration as other", () => {
    const method: Method = { httpMethod: "GET", methodIntegration: { type: "MOCK" } };
    expect(methodFormOf(method).integration).toBe("other");
  });
});

describe("routeFormOf", () => {
  const route = (key: string): RouteRow => ({
    id: "r1",
    key,
    authorizationType: "NONE",
    integrationType: "AWS_PROXY",
    integrationUri: FUNCTION_ARN,
    twoWay: false,
  });

  it("splits an HTTP route key into method and path", () => {
    expect(routeFormOf(API_TYPES.http, route("GET /items/{id}"))).toMatchObject({
      method: "GET",
      path: "/items/{id}",
      isDefault: false,
      functionArn: FUNCTION_ARN,
    });
  });

  it("flags the $default route", () => {
    expect(routeFormOf(API_TYPES.http, route("$default")).isDefault).toBe(true);
  });
});

describe("authorizerFormOf", () => {
  const authorizer: AuthorizerRow = {
    id: "a1",
    name: "users",
    type: "COGNITO_USER_POOLS",
    identitySource: "method.request.header.Authorization",
    providerArns: [cognitoPoolArn(REGION, "pool-1")],
  };

  it("reads the Cognito pool ID", () => {
    expect(authorizerFormOf(authorizer).poolId).toBe("pool-1");
  });

  it("reads a query string identity source", () => {
    const form = authorizerFormOf({
      ...authorizer,
      type: "REQUEST",
      identitySource: "$request.querystring.token",
    });
    expect(form).toMatchObject({ identityKind: "querystring", identityNames: "token" });
  });
});
