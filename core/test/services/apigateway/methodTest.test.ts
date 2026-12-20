import { describe, expect, it, vi } from "vitest";
import type { Method } from "@aws-sdk/client-api-gateway";
import { NO_STAGE_HINT } from "#services/apigateway/constants.ts";
import {
  routeRequestOf,
  runMethodTest,
  runRouteTest,
  type MethodTestInput,
} from "#services/apigateway/methodTest.ts";
import type { RouteRow } from "#services/apigateway/routeRows.ts";

const LAMBDA_URI =
  "arn:aws:apigateway:us-east-1:lambda:path/2015-03-31/functions/arn:aws:lambda:us-east-1:000000000000:function:echo/invocations";

const fakeFetch = () =>
  vi.fn(
    async (_url: string | Request | URL, _init?: RequestInit) =>
      new Response("{}", { status: 200 }),
  );

const input = (overrides: Partial<MethodTestInput> = {}): MethodTestInput => ({
  base: "/aws",
  apiId: "abc",
  stages: [{ name: "dev" }, { name: "prod" }],
  resourcePath: "/items/{id}",
  method: { httpMethod: "GET" } as Method,
  ...overrides,
});

describe("runMethodTest", () => {
  it("calls the first stage with encoded path params and query", async () => {
    const fetcher = fakeFetch();
    const result = await runMethodTest(input({ pathParams: { id: "a/b" }, query: "x=1" }), fetcher);

    expect(fetcher).toHaveBeenCalledWith(
      "/aws/restapis/abc/dev/_user_request_/items/a%2Fb?x=1",
      expect.objectContaining({ method: "GET" }),
    );
    expect(result.stage).toBe("dev");
    expect(result.status).toBe(200);
  });

  it("uses GET for ANY without requestMethod", async () => {
    const fetcher = fakeFetch();
    await runMethodTest(input({ method: { httpMethod: "ANY" } as Method }), fetcher);

    expect(fetcher.mock.calls[0][1]).toMatchObject({ method: "GET", body: undefined });
  });

  it("sends the body as a Blob for ANY with requestMethod POST", async () => {
    const fetcher = fakeFetch();
    await runMethodTest(
      input({ method: { httpMethod: "ANY" } as Method, requestMethod: "POST", body: "hi" }),
      fetcher,
    );
    const init = fetcher.mock.calls[0][1];

    expect(init).toMatchObject({ method: "POST" });
    expect(init?.body).toBeInstanceOf(Blob);
  });

  it("drops the body on a bodyless method", async () => {
    const fetcher = fakeFetch();
    await runMethodTest(input({ body: "hi" }), fetcher);

    expect(fetcher.mock.calls[0][1]?.body).toBeUndefined();
  });

  it("throws NO_STAGE_HINT without calling fetch when there is no stage", async () => {
    const fetcher = fakeFetch();

    await expect(runMethodTest(input({ stages: [] }), fetcher)).rejects.toThrow(NO_STAGE_HINT);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("returns the Lambda function name", async () => {
    const result = await runMethodTest(
      input({
        method: {
          httpMethod: "GET",
          methodIntegration: { type: "AWS_PROXY", uri: LAMBDA_URI },
        } as Method,
      }),
      fakeFetch(),
    );

    expect(result.functionName).toBe("echo");
  });
});

const FUNCTION_ARN = "arn:aws:lambda:us-east-1:000000000000:function:echo";

const route = (key: string, overrides: Partial<RouteRow> = {}): RouteRow => ({
  id: "r1",
  key,
  authorizationType: "NONE",
  twoWay: false,
  ...overrides,
});

const sentHeaders = (fetcher: ReturnType<typeof fakeFetch>) =>
  fetcher.mock.calls[0][1]?.headers as [string, string][] | undefined;

describe("routeRequestOf", () => {
  it("splits a route key into method and path", () => {
    expect(routeRequestOf("GET /orders/{id}")).toEqual({
      declared: "GET",
      pathTemplate: "/orders/{id}",
    });
    expect(routeRequestOf("ANY /{proxy+}")).toEqual({ declared: "ANY", pathTemplate: "/{proxy+}" });
  });

  it("lets $default take any method and the given path", () => {
    expect(routeRequestOf("$default")).toEqual({ declared: "ANY", pathTemplate: "/" });
    expect(routeRequestOf("$default", "a/b")).toEqual({ declared: "ANY", pathTemplate: "/a/b" });
  });
});

describe("runRouteTest", () => {
  it("calls $default with the route's path and method", async () => {
    const fetcher = fakeFetch();
    const result = await runRouteTest(
      "/aws",
      "abc",
      route("GET /orders/{id}"),
      { pathParams: { id: "a/b" } },
      fetcher,
    );

    expect(fetcher).toHaveBeenCalledWith(
      "/aws/restapis/abc/$default/_user_request_/orders/a%2Fb",
      expect.objectContaining({ method: "GET" }),
    );
    expect(result.stage).toBe("$default");
  });

  it("sends requestMethod on an ANY route with a greedy path", async () => {
    const fetcher = fakeFetch();
    await runRouteTest(
      "/aws",
      "abc",
      route("ANY /{proxy+}"),
      { requestMethod: "POST", pathParams: { proxy: "x/y" } },
      fetcher,
    );

    expect(fetcher.mock.calls[0][0]).toBe("/aws/restapis/abc/$default/_user_request_/x/y");
    expect(fetcher.mock.calls[0][1]).toMatchObject({ method: "POST" });
  });

  it("calls path on the $default route, GET by default", async () => {
    const fetcher = fakeFetch();
    await runRouteTest("/aws", "abc", route("$default"), { path: "/hello" }, fetcher);
    await runRouteTest("/aws", "abc", route("$default"), {}, fetcher);
    await runRouteTest("/aws", "abc", route("$default"), { path: "hello" }, fetcher);

    expect(fetcher.mock.calls[0][0]).toBe("/aws/restapis/abc/$default/_user_request_/hello");
    expect(fetcher.mock.calls[0][1]).toMatchObject({ method: "GET" });
    expect(fetcher.mock.calls[1][0]).toBe("/aws/restapis/abc/$default/_user_request_/");
    expect(fetcher.mock.calls[2][0]).toBe("/aws/restapis/abc/$default/_user_request_/hello");
  });

  it("sends a body without Content-Type as JSON", async () => {
    const fetcher = fakeFetch();
    await runRouteTest("/aws", "abc", route("POST /items"), { body: '{"k":"v"}' }, fetcher);

    expect(sentHeaders(fetcher)).toEqual([["Content-Type", "application/json"]]);
  });

  it("keeps a Content-Type the caller set, in any case", async () => {
    const fetcher = fakeFetch();
    await runRouteTest(
      "/aws",
      "abc",
      route("POST /items"),
      { body: "hi", headers: [["content-type", "text/plain"]] },
      fetcher,
    );

    expect(sentHeaders(fetcher)).toEqual([["content-type", "text/plain"]]);
  });

  it("returns the Lambda function name of the route", async () => {
    const result = await runRouteTest(
      "/aws",
      "abc",
      route("GET /items", { integrationType: "AWS_PROXY", integrationUri: FUNCTION_ARN }),
      {},
      fakeFetch(),
    );

    expect(result.functionName).toBe("echo");
  });
});

describe("runMethodTest headers", () => {
  it("adds no Content-Type to a REST body", async () => {
    const fetcher = fakeFetch();
    await runMethodTest(
      input({ method: { httpMethod: "POST" } as Method, body: '{"a":1}' }),
      fetcher,
    );

    expect(sentHeaders(fetcher)).toBeUndefined();
  });
});
