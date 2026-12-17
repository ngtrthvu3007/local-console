import { describe, expect, it, vi } from "vitest";
import type { Method } from "@aws-sdk/client-api-gateway";
import { NO_STAGE_HINT } from "#services/apigateway/constants.ts";
import { runMethodTest, type MethodTestInput } from "#services/apigateway/methodTest.ts";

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
