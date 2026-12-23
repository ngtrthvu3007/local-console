import { describe, expect, it } from "vitest";
import {
  AUTHORIZER_TEST_NOTE,
  authorizerFormDefaults,
  AUTHORIZER_TYPE_LOCKED,
  IAM_NOTE,
  LOCKED_INTEGRATION,
  METHOD_FORM_DEFAULTS,
  NO_STAGE_HINT,
  resourceNotFoundMessage,
  ROUTE_FORM_DEFAULTS,
  SELECTION_EXPRESSION_REPLIES,
  STAGES_DESCRIPTION,
  TWO_WAY_LOCKED,
  ACCESS_TOKEN_NOTE,
  LOCAL_ISSUER_POPOVER,
} from "@localconsole/core/apigateway";
import { staticFlociNoteText } from "@localconsole/core/shared";
import { APP_DATA_WARNING, DEFAULT_GROUPS, MCP_MAX_TEXT_CHARS } from "../../src/mcp/constants.ts";
import { APIGATEWAY_TOOLS } from "../../src/mcp/tools/apigateway.ts";
import { agentText } from "../../src/mcp/wording.ts";
import { failsWith, toolKit } from "./toolKit.ts";

const { tool, namesWith, messagesOf, run } = toolKit(APIGATEWAY_TOOLS);

const REGION = "us-east-1";
const PUBLIC_URL = "http://localhost:4566";
const INTERNAL_URL = "http://floci:4566";
const LAMBDA_ARN = "arn:aws:lambda:us-east-1:000000000000:function:orders";
const LAMBDA_URI = `arn:aws:apigateway:${REGION}:lambda:path/2015-03-31/functions/${LAMBDA_ARN}/invocations`;
const POOL_ARN = "arn:aws:cognito-idp:us-east-1:000000000000:userpool/us-east-1_abc";
const CREATED = new Date("2026-12-01T00:00:00Z");
const UPDATED = new Date("2026-12-02T00:00:00Z");

const FUNCTION_ARN = "arn:aws:lambda:us-east-1:000000000000:function:todo";

const ROWS = [
  { id: "rest1", name: "shop", version: "v1", type: "REST", created: CREATED },
  { id: "http1", name: "edge", version: "v2", type: "HTTP", created: CREATED },
  { id: "ws1", name: "chat", version: "v2", type: "WebSocket" },
];

const fakeApigateway = (overrides: object = {}) => {
  const fake = {
    listApis: async () => ({ rows: ROWS, failures: [] }),
    getApi: async ({ apiId }: { apiId: string }) =>
      apiId === "ws1"
        ? { name: "chat", type: "WebSocket", routeSelection: "$request.body.action" }
        : { name: "shop", description: "Shop API", type: "REST", created: CREATED },
    listResources: async () => [
      { id: "root", path: "/" },
      {
        id: "items",
        path: "/items",
        resourceMethods: {
          GET: {
            httpMethod: "GET",
            authorizationType: "NONE",
            methodIntegration: { type: "AWS_PROXY", uri: LAMBDA_URI },
          },
          POST: {
            httpMethod: "POST",
            authorizationType: "CUSTOM",
            authorizerId: "auth1",
            methodIntegration: { type: "HTTP_PROXY", uri: "http://backend/items" },
          },
          PUT: { httpMethod: "PUT", methodIntegration: { type: "MOCK" } },
        },
      },
    ],
    listRoutes: async () => [
      {
        id: "r1",
        key: "GET /items",
        authorizationType: "NONE",
        integrationType: "AWS_PROXY",
        integrationUri: LAMBDA_ARN,
        twoWay: true,
      },
      { id: "r2", key: "$default", authorizationType: "NONE", twoWay: false },
    ],
    listAuthorizers: async () => [
      {
        id: "cog",
        name: "pool",
        type: "COGNITO_USER_POOLS",
        identitySource: "method.request.header.Authorization",
        providerArns: [POOL_ARN],
      },
      {
        id: "jwt",
        name: "tokens",
        type: "JWT",
        identitySource: "$request.header.Authorization",
        issuer: "https://issuer.example",
        audience: ["a", "b"],
      },
    ],
    listStages: async () => [{ name: "dev", deploymentId: "dep1", updated: UPDATED }],
    ...overrides,
  };

  return {
    getResource: async (_apiId: string, resourceId: string) => {
      const found = (await fake.listResources()).find((item) => item.id === resourceId);
      if (!found) throw new Error(resourceNotFoundMessage(resourceId));

      return found;
    },
    ...fake,
  };
};

const services = (overrides: object = {}) => ({
  region: REGION,
  flociPublicUrl: PUBLIC_URL,
  flociUrl: INTERNAL_URL,
  cognito,
  apigateway: fakeApigateway(overrides),
});

const cognito = {
  getUserPool: async (id: string) => {
    if (id === "nope") throw Object.assign(new Error("x"), { name: "ResourceNotFoundException" });
    return { Id: id };
  },
};

const read = async (input: object, overrides: object = {}) =>
  (await run("apigateway_read_api", input, services(overrides))).structuredContent!;

describe("API Gateway tools", () => {
  it("is a group that is not on by default", () => {
    expect(APIGATEWAY_TOOLS.id).toBe("apigateway");
    expect(DEFAULT_GROUPS).not.toContain("apigateway");
    expect(namesWith("readOnlyHint")).toEqual(["apigateway_read_api"]);
  });

  it("has 17 tools in the order of the spec, one of them read-only", () => {
    expect(APIGATEWAY_TOOLS.tools.map((item) => item.name)).toEqual([
      "apigateway_read_api",
      "apigateway_create_api",
      "apigateway_update_api",
      "apigateway_delete_api",
      "apigateway_create_resource",
      "apigateway_delete_resource",
      "apigateway_put_method",
      "apigateway_delete_method",
      "apigateway_create_route",
      "apigateway_update_route",
      "apigateway_delete_route",
      "apigateway_create_authorizer",
      "apigateway_update_authorizer",
      "apigateway_delete_authorizer",
      "apigateway_create_stage",
      "apigateway_delete_stage",
      "apigateway_test_method",
    ]);
    expect(namesWith("readOnlyHint")).toHaveLength(1);
  });

  it("describes the stages note", () => {
    expect(tool("apigateway_read_api").description).toContain(STAGES_DESCRIPTION);
  });

  it("lists the APIs with ISO dates and no empty field", async () => {
    const { items } = await read({ method: "list" });

    expect(items).toEqual([
      { api: "rest1", name: "shop", type: "REST", createdAt: "2026-12-01T00:00:00.000Z" },
      { api: "http1", name: "edge", type: "HTTP", createdAt: "2026-12-01T00:00:00.000Z" },
      { api: "ws1", name: "chat", type: "WebSocket" },
    ]);
  });

  it("reports an API family that failed to load", async () => {
    const result = await read(
      { method: "list" },
      {
        listApis: async () => ({
          rows: [],
          failures: [{ family: "REST", error: new Error("boom") }],
        }),
      },
    );

    expect(result.failures).toEqual(["REST: boom"]);
  });

  it("asks for api on every method except list", async () => {
    for (const method of ["get", "resources", "routes", "authorizers", "stages"])
      expect(messagesOf("apigateway_read_api", { method })).toEqual([
        `Enter api for method "${method}".`,
      ]);
  });

  it("fails on an unknown API", async () => {
    await failsWith(
      run("apigateway_read_api", { method: "get", api: "x" }, services()),
      "API x not found.",
    );
  });

  it("gets an API, with routeSelection on WebSocket", async () => {
    expect(await read({ method: "get", api: "rest1" })).toMatchObject({
      api: "rest1",
      name: "shop",
      description: "Shop API",
      type: "REST",
      createdAt: "2026-12-01T00:00:00.000Z",
    });
    expect(await read({ method: "get", api: "ws1" })).toMatchObject({
      routeSelection: "$request.body.action",
    });
  });

  it("keeps resources for REST and routes for HTTP and WebSocket", async () => {
    await failsWith(
      run("apigateway_read_api", { method: "resources", api: "http1" }, services()),
      "Method resources is for REST APIs only.",
    );
    await failsWith(
      run("apigateway_read_api", { method: "routes", api: "rest1" }, services()),
      "Method routes is for HTTP and WebSocket APIs only.",
    );
  });

  it("reads resources with their methods and no raw resourceMethods", async () => {
    const { items } = await read({ method: "resources", api: "rest1" });

    expect(items[0]).toEqual({ resource: "root", path: "/" });
    expect(items[1]).not.toHaveProperty("resourceMethods");
    expect(items[1].methods).toEqual([
      { httpMethod: "GET", integration: "lambda", function: LAMBDA_ARN, authorization: "NONE" },
      {
        httpMethod: "POST",
        integration: "http",
        url: "http://backend/items",
        authorization: "auth1",
      },
      { httpMethod: "PUT", integration: "mock", authorization: "NONE" },
    ]);
  });

  it("reads routes, with twoWay only on WebSocket", async () => {
    const http = (await read({ method: "routes", api: "http1" })).items;
    const webSocket = (await read({ method: "routes", api: "ws1" })).items;

    expect(http[0]).toEqual({
      route: "r1",
      routeKey: "GET /items",
      integration: "lambda",
      function: LAMBDA_ARN,
      authorization: "NONE",
    });
    expect(http[0]).not.toHaveProperty("twoWay");
    expect(webSocket[0].twoWay).toBe(true);
    expect(webSocket[1]).toEqual({
      route: "r2",
      routeKey: "$default",
      authorization: "NONE",
      twoWay: false,
    });
  });

  it("reads authorizers: user pool ID, JWT issuer and audience, identity names as an array", async () => {
    const { items } = await read({ method: "authorizers", api: "rest1" });

    expect(items[0]).toEqual({
      authorizer: "cog",
      name: "pool",
      type: "COGNITO_USER_POOLS",
      userPool: "us-east-1_abc",
      identityKind: "header",
      identityNames: ["Authorization"],
    });
    expect(items[1]).toMatchObject({
      issuer: "https://issuer.example",
      audience: ["a", "b"],
      identityNames: ["Authorization"],
    });
  });

  it("reads stages with the machine and compose URLs, or the WebSocket URLs", async () => {
    const rest = (await read({ method: "stages", api: "rest1" })).items[0];
    const webSocket = (await read({ method: "stages", api: "ws1" })).items[0];

    expect(rest).toEqual({
      stage: "dev",
      deploymentId: "dep1",
      updatedAt: "2026-12-02T00:00:00.000Z",
      invokeUrl: `${PUBLIC_URL}/restapis/rest1/dev/_user_request_/`,
      composeInvokeUrl: `${INTERNAL_URL}/restapis/rest1/dev/_user_request_/`,
    });
    expect(webSocket).toMatchObject({
      stage: "dev",
      webSocketUrl: expect.stringContaining("ws1.execute-api.us-east-1"),
      connectionsUrl: `${PUBLIC_URL}/execute-api/ws1/dev/@connections`,
    });
    expect(webSocket).not.toHaveProperty("invokeUrl");
  });

  it("points the console link at the API list, or at the API with its version", async () => {
    const urls: string[] = [];
    const handler = toolKit(APIGATEWAY_TOOLS).handlerOf("apigateway_read_api", services());
    for (const input of [{ method: "list" }, { method: "get", api: "http1" }])
      urls.push(JSON.stringify((await handler(input)).content));

    expect(urls[0]).toContain("/apigateway/apis");
    expect(urls[1]).toContain("/apigateway/v2/http1");
  });
});

const ROUTE_ROWS = [
  {
    id: "r1",
    key: "GET /items",
    authorizationType: "NONE",
    integrationType: "AWS_PROXY",
    integrationUri: LAMBDA_ARN,
    twoWay: false,
  },
  { id: "r2", key: "POST /items", authorizationType: "NONE", twoWay: false },
];

const calls = () => {
  const seen: Record<string, unknown[]> = {};
  const record =
    (name: string, result: unknown = undefined) =>
    async (...args: unknown[]) => {
      seen[name] = args;
      return result;
    };

  return { seen, record };
};

const writeServices = (overrides: object = {}) => ({
  ...services(overrides),
  lambda: { getFunction: async () => ({ Configuration: { FunctionArn: FUNCTION_ARN } }) },
});

const writeRun = (name: string, input: object, overrides: object = {}) =>
  run(name, input, writeServices(overrides));

describe("API Gateway write tools", () => {
  it("annotates the write tools", () => {
    const destructive = namesWith("destructiveHint");

    expect(destructive).toEqual([
      "apigateway_delete_api",
      "apigateway_delete_resource",
      "apigateway_delete_method",
      "apigateway_delete_route",
      "apigateway_update_authorizer",
      "apigateway_delete_authorizer",
      "apigateway_delete_stage",
    ]);
    for (const name of [
      "apigateway_create_api",
      "apigateway_create_resource",
      "apigateway_create_route",
      "apigateway_create_authorizer",
      "apigateway_create_stage",
      "apigateway_test_method",
    ])
      expect(tool(name).annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    for (const name of [
      "apigateway_update_api",
      "apigateway_put_method",
      "apigateway_update_route",
    ])
      expect(tool(name).annotations).toMatchObject({ idempotentHint: true });
  });

  it("creates an HTTP API from a function name, reporting grant failures without isError", async () => {
    const { seen } = calls();
    const result = await writeRun(
      "apigateway_create_api",
      { name: "edge", function: "todo" },
      {
        createApi: async (...args: unknown[]) => {
          seen.createApi = args;
          return { api: { version: "v2", apiId: "new1" }, failures: ["Couldn't grant: x"] };
        },
      },
    );

    expect(seen.createApi).toEqual([
      expect.objectContaining({
        type: "HTTP",
        name: "edge",
        functionArn: FUNCTION_ARN,
        grant: true,
      }),
    ]);
    expect(result.isError).toBeUndefined();
    expect(result.structuredContent).toMatchObject({
      api: "new1",
      type: "HTTP",
      failures: ["Couldn't grant: x"],
    });
  });

  it("refuses function on an API that isn't HTTP", async () => {
    for (const type of ["REST", "WebSocket"])
      await failsWith(
        writeRun("apigateway_create_api", { type, name: "x", function: "todo" }),
        "function is for HTTP APIs only.",
      );
  });

  it("updates only the fields sent, keeping the rest from getApi", async () => {
    const { seen, record } = calls();
    await writeRun(
      "apigateway_update_api",
      { api: "rest1", description: "New" },
      { updateApi: record("updateApi") },
    );

    expect(seen.updateApi).toEqual([
      { version: "v1", apiId: "rest1" },
      expect.objectContaining({ name: "shop", description: "New" }),
    ]);
    await failsWith(
      writeRun("apigateway_update_api", { api: "rest1" }),
      "Send at least one setting to change.",
    );
  });

  it("creates a resource under root when no parent is sent", async () => {
    const { seen } = calls();
    const result = await writeRun(
      "apigateway_create_resource",
      { api: "rest1", pathPart: "orders" },
      {
        listResources: async () => [{ id: "root", path: "/" }],
        createResource: async (...args: unknown[]) => {
          seen.createResource = args;
          return { id: "res9", path: "/orders" };
        },
      },
    );

    expect(seen.createResource).toEqual(["rest1", "root", "orders"]);
    expect(result.structuredContent).toMatchObject({ resource: "res9", path: "/orders" });
    await failsWith(
      writeRun("apigateway_create_resource", { api: "http1", pathPart: "orders" }),
      "apigateway_create_resource is for REST APIs only.",
    );
  });

  it("puts a new method with the form defaults and created: true", async () => {
    const { seen } = calls();
    const result = await writeRun(
      "apigateway_put_method",
      { api: "rest1", resource: "root", httpMethod: "GET", function: "todo" },
      {
        saveMethod: async (...args: unknown[]) => {
          seen.saveMethod = args;
          return { failures: [] };
        },
      },
    );

    expect(seen.saveMethod).toEqual([
      "rest1",
      { id: "root", path: "/" },
      expect.objectContaining({
        ...METHOD_FORM_DEFAULTS,
        httpMethod: "GET",
        functionArn: FUNCTION_ARN,
      }),
      undefined,
    ]);
    expect(result.structuredContent).toMatchObject({ created: true });
    expect(result.structuredContent).not.toHaveProperty("failures");
  });

  it("edits an existing method from methodFormOf, and refuses to retarget an unknown integration", async () => {
    const { seen } = calls();
    const result = await writeRun(
      "apigateway_put_method",
      { api: "rest1", resource: "items", httpMethod: "GET", authorization: "AWS_IAM" },
      {
        saveMethod: async (...args: unknown[]) => {
          seen.saveMethod = args;
          return { failures: [] };
        },
      },
    );

    expect(seen.saveMethod).toEqual([
      "rest1",
      { id: "items", path: "/items" },
      expect.objectContaining({ functionArn: LAMBDA_ARN, authorization: "AWS_IAM" }),
      expect.objectContaining({ httpMethod: "GET" }),
    ]);
    expect(result.structuredContent).toMatchObject({ created: false });
    await failsWith(
      writeRun("apigateway_put_method", {
        api: "rest1",
        resource: "items",
        httpMethod: "PUT",
        url: "http://x.test",
      }),
      LOCKED_INTEGRATION,
    );
    await failsWith(
      writeRun("apigateway_put_method", {
        api: "http1",
        resource: "root",
        httpMethod: "GET",
      }),
      "apigateway_put_method is for REST APIs only.",
    );
  });

  it("saves an authorization-only change on a method the console can't edit, keeping its integration", async () => {
    const { seen } = calls();
    const result = await writeRun(
      "apigateway_put_method",
      { api: "rest1", resource: "items", httpMethod: "PUT", authorization: "AWS_IAM" },
      {
        saveMethod: async (...args: unknown[]) => {
          seen.saveMethod = args;
          return { failures: [] };
        },
      },
    );

    expect(result.isError).toBeUndefined();
    expect(seen.saveMethod).toEqual([
      "rest1",
      { id: "items", path: "/items" },
      expect.objectContaining({ integration: "other", authorization: "AWS_IAM" }),
      expect.objectContaining({ httpMethod: "PUT" }),
    ]);
  });

  it("creates a stage: autoDeploy for HTTP only, with the invoke URL", async () => {
    const { seen } = calls();
    const create = (api: string) => {
      delete seen.createStage;

      return writeRun(
        "apigateway_create_stage",
        { api, stage: "dev" },
        {
          createStage: async (...args: unknown[]) => {
            seen.createStage = args;
          },
          listStages: async () => [],
        },
      );
    };

    const http = await create("http1");
    expect(seen.createStage).toEqual([{ version: "v2", apiId: "http1" }, "dev", true]);
    expect(http.structuredContent).toMatchObject({ stage: "dev", invokeUrl: expect.any(String) });

    await create("rest1");
    expect(seen.createStage).toEqual([{ version: "v1", apiId: "rest1" }, "dev", false]);
  });

  it("deletes one thing and returns its ID or name", async () => {
    const { seen, record } = calls();
    const overrides = {
      deleteApi: record("deleteApi"),
      deleteResource: record("deleteResource"),
      deleteMethod: record("deleteMethod"),
      deleteStage: record("deleteStage"),
    };

    expect(
      (await writeRun("apigateway_delete_api", { api: "rest1" }, overrides)).structuredContent,
    ).toMatchObject({ deleted: "rest1" });
    expect(
      (await writeRun("apigateway_delete_resource", { api: "rest1", resource: "items" }, overrides))
        .structuredContent,
    ).toMatchObject({ deleted: "items" });
    expect(
      (
        await writeRun(
          "apigateway_delete_method",
          { api: "rest1", resource: "items", httpMethod: "GET" },
          overrides,
        )
      ).structuredContent,
    ).toMatchObject({ deleted: "GET" });
    expect(
      (await writeRun("apigateway_delete_stage", { api: "http1", stage: "dev" }, overrides))
        .structuredContent,
    ).toMatchObject({ deleted: "dev" });
    expect(seen.deleteMethod).toEqual(["rest1", "items", "GET"]);
    expect(seen.deleteStage).toEqual([{ version: "v2", apiId: "http1" }, "dev"]);
  });

  it("describes test_method with the authorizer, IAM and app data notes", () => {
    const { description } = tool("apigateway_test_method");

    for (const note of [AUTHORIZER_TEST_NOTE, IAM_NOTE, APP_DATA_WARNING])
      expect(description).toContain(note);
  });

  it("tests a method through Floci, with headers as objects and a Lambda logs link", async () => {
    const requests: { url: string; init: RequestInit }[] = [];
    const original = globalThis.fetch;
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      requests.push({ url, init });
      return new Response("hello", { status: 200, headers: { "x-app": "1" } });
    }) as typeof fetch;

    try {
      const result = await writeRun(
        "apigateway_test_method",
        {
          api: "rest1",
          resource: "items",
          httpMethod: "GET",
          headers: { Authorization: "abc" },
          query: "a=1",
        },
        {},
      );

      expect(requests[0].url).toBe(`${INTERNAL_URL}/restapis/rest1/dev/_user_request_/items?a=1`);
      expect(requests[0].init.headers).toEqual([["Authorization", "abc"]]);
      expect(result.structuredContent).toMatchObject({
        status: 200,
        body: "hello",
        headers: { "x-app": "1" },
        stage: "dev",
      });
      expect(result.structuredContent!.logsUrl).toContain("/lambda/functions/orders?tab=monitor");
    } finally {
      globalThis.fetch = original;
    }
  });

  it("asks for a missing path parameter instead of calling the API", async () => {
    const original = globalThis.fetch;
    const calls: string[] = [];
    globalThis.fetch = (async (url: string) => {
      calls.push(url);
      return new Response("ok");
    }) as typeof fetch;

    try {
      const testWith = (pathParams?: object) =>
        writeRun(
          "apigateway_test_method",
          { api: "rest1", resource: "one", httpMethod: "GET", pathParams },
          {
            getResource: async () => ({
              id: "one",
              path: "/orders/{id}/{proxy+}",
              resourceMethods: { GET: { httpMethod: "GET" } },
            }),
          },
        );

      await failsWith(testWith({ id: "1" }), "Send pathParams for: proxy.");
      await failsWith(testWith(), "Send pathParams for: id, proxy.");
      expect(calls).toEqual([]);
      expect((await testWith({ id: "1", proxy: "a/b" })).isError).toBeUndefined();
      expect(calls[0]).toContain("/orders/1/a/b");
    } finally {
      globalThis.fetch = original;
    }
  });

  it("sends requestMethod for an ANY method, and reports truncated only when the body is cut", async () => {
    const original = globalThis.fetch;
    const methods: (string | undefined)[] = [];
    let reply = "x".repeat(MCP_MAX_TEXT_CHARS + 1);
    globalThis.fetch = (async (_url: string, init: RequestInit) => {
      methods.push(init.method);
      return new Response(reply, { status: 200 });
    }) as typeof fetch;
    const anyMethod = {
      listResources: async () => [
        {
          id: "items",
          path: "/items",
          resourceMethods: { ANY: { httpMethod: "ANY", methodIntegration: { type: "MOCK" } } },
        },
      ],
    };
    const test = (input: object = {}) =>
      writeRun(
        "apigateway_test_method",
        { api: "rest1", resource: "items", httpMethod: "ANY", ...input },
        anyMethod,
      );

    try {
      const cut = await test({ requestMethod: "DELETE" });
      reply = "short";
      const whole = await test();

      expect(methods).toEqual(["DELETE", "GET"]);
      expect(cut.structuredContent).toMatchObject({ truncated: true });
      expect((cut.structuredContent!.body as string).length).toBe(MCP_MAX_TEXT_CHARS);
      expect(whole.structuredContent).not.toHaveProperty("truncated");
      await expect(async () => test({ requestMethod: "ANY" })).rejects.toThrow("requestMethod");
    } finally {
      globalThis.fetch = original;
    }
  });

  it("fails test_method on a method the resource doesn't have, or with no stage", async () => {
    await failsWith(
      writeRun("apigateway_test_method", { api: "rest1", resource: "items", httpMethod: "DELETE" }),
      "Method DELETE isn't on /items.",
    );
    await failsWith(
      writeRun(
        "apigateway_test_method",
        { api: "rest1", resource: "items", httpMethod: "GET" },
        { listStages: async () => [] },
      ),
      agentText(NO_STAGE_HINT),
    );
  });

  it("tests an HTTP API route by ID or key through $default", async () => {
    const requests: { url: string; init: RequestInit }[] = [];
    const original = globalThis.fetch;
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      requests.push({ url, init });
      return new Response("hello", { status: 200 });
    }) as typeof fetch;

    try {
      const byId = await writeRun("apigateway_test_method", { api: "http1", route: "r1" });
      const byKey = await writeRun("apigateway_test_method", { api: "http1", route: "GET /items" });
      await writeRun("apigateway_test_method", {
        api: "http1",
        route: "$default",
        path: "/x",
        requestMethod: "PUT",
      });

      const itemsUrl = `${INTERNAL_URL}/restapis/http1/$default/_user_request_/items`;
      expect(requests.map(({ url }) => url)).toEqual([
        itemsUrl,
        itemsUrl,
        `${INTERNAL_URL}/restapis/http1/$default/_user_request_/x`,
      ]);
      expect(requests[2].init.method).toBe("PUT");
      for (const result of [byId, byKey]) {
        expect(result.structuredContent).toMatchObject({
          status: 200,
          body: "hello",
          stage: "$default",
        });
        expect(result.structuredContent!.logsUrl).toContain("/lambda/functions/orders?tab=monitor");
      }
    } finally {
      globalThis.fetch = original;
    }
  });

  it("fails test_method on a missing route or a missing route path parameter", async () => {
    await failsWith(
      writeRun("apigateway_test_method", { api: "http1", route: "nope" }),
      "Route nope not found. Get route IDs and keys from apigateway_read_api method routes.",
    );
    await failsWith(
      writeRun(
        "apigateway_test_method",
        { api: "http1", route: "r1" },
        {
          listRoutes: async () => [
            { id: "r1", key: "GET /orders/{id}", authorizationType: "NONE", twoWay: false },
          ],
        },
      ),
      "Send pathParams for: id.",
    );
  });

  it("says which inputs each API type takes in test_method", async () => {
    const PATH_ONLY_DEFAULT =
      "path is for the $default route of an HTTP API: send pathParams for the {name} parts of a path.";
    const cases: [object, string][] = [
      [{ api: "http1" }, "Send route (route ID or key, like GET /orders/{id}) for an HTTP API."],
      [
        { api: "http1", route: "r1", resource: "items" },
        "resource and httpMethod are for REST APIs: for an HTTP API send route.",
      ],
      [
        { api: "rest1", resource: "items", httpMethod: "GET", route: "r1" },
        "route is for HTTP APIs: for a REST API send resource and httpMethod.",
      ],
      [{ api: "rest1", resource: "items" }, "Send resource and httpMethod for a REST API."],
      [
        { api: "ws1", route: "r1" },
        "apigateway_test_method works on REST and HTTP APIs, not WebSocket APIs.",
      ],
      [{ api: "rest1", resource: "items", httpMethod: "GET", path: "/other" }, PATH_ONLY_DEFAULT],
      [{ api: "http1", route: "r1", path: "/other" }, PATH_ONLY_DEFAULT],
      [
        { api: "rest1", resource: "items", httpMethod: "GET", requestMethod: "DELETE" },
        "requestMethod is for an ANY method or route, or $default: this one always sends GET.",
      ],
      [
        { api: "http1", route: "r1", requestMethod: "DELETE" },
        "requestMethod is for an ANY method or route, or $default: this one always sends GET.",
      ],
    ];
    for (const [input, message] of cases)
      await failsWith(writeRun("apigateway_test_method", input), message);
  });

  it("describes test_method for HTTP routes with an authorizer", () => {
    expect(tool("apigateway_test_method").description).toContain(
      "A route with an authorizer answers 401 unless headers carry Authorization.",
    );
  });

  it("creates a route: HTTP method + path, WebSocket routeKey, REST refused", async () => {
    const { seen } = calls();
    const create = (input: object) =>
      writeRun("apigateway_create_route", input, {
        listRoutes: async () => [{ id: "r1", key: "GET /items", twoWay: false }],
        createRoute: async (...args: unknown[]) => {
          seen.createRoute = args;
          return { routeId: "new1", failures: [] };
        },
      });

    const http = await create({ api: "http1", method: "POST", path: "/orders", function: "todo" });

    expect(seen.createRoute).toEqual([
      "http1",
      "HTTP",
      expect.objectContaining({
        routeKey: "POST /orders",
        integration: "lambda",
        functionArn: FUNCTION_ARN,
        authorization: ROUTE_FORM_DEFAULTS.authorization,
        grant: true,
      }),
    ]);
    expect(http.structuredContent).toMatchObject({ route: "new1", routeKey: "POST /orders" });
    expect(http.structuredContent).not.toHaveProperty("failures");

    await create({ api: "ws1", routeKey: "$default", function: "todo", twoWay: true });
    expect(seen.createRoute).toEqual([
      "ws1",
      "WebSocket",
      expect.objectContaining({ routeKey: "$default", twoWay: true }),
    ]);
    await failsWith(
      create({ api: "http1", method: "GET", path: "/items", function: "todo" }),
      "Route GET /items already exists.",
    );
    await failsWith(
      create({ api: "rest1", method: "GET", path: "/x" }),
      "apigateway_create_route is for HTTP and WebSocket APIs only.",
    );
  });

  it("updates a route from routeFormOf, ignoring its own key when checking duplicates", async () => {
    const { seen } = calls();
    const update = (input: object) =>
      writeRun("apigateway_update_route", input, {
        listRoutes: async () => ROUTE_ROWS,
        updateRoute: async (...args: unknown[]) => {
          seen.updateRoute = args;
          return { failures: [] };
        },
      });

    const result = await update({ api: "http1", route: "r1", authorization: "AWS_IAM" });

    expect(seen.updateRoute).toEqual([
      "http1",
      "HTTP",
      ROUTE_ROWS[0],
      expect.objectContaining({
        routeKey: "GET /items",
        integration: "lambda",
        functionArn: LAMBDA_ARN,
        authorization: "AWS_IAM",
      }),
    ]);
    expect(result.structuredContent).toMatchObject({ route: "r1", routeKey: "GET /items" });
    await failsWith(update({ api: "http1", route: "r1" }), "Send at least one setting to change.");
    await failsWith(update({ api: "http1", route: "nope", path: "/x" }), "Route nope not found.");
    await update({ api: "http1", route: "r1", method: "GET", path: "/items" });
    await failsWith(
      update({ api: "http1", route: "r2", method: "GET", path: "/items" }),
      "Route GET /items already exists.",
    );
    await failsWith(
      update({ api: "rest1", route: "r1", path: "/x" }),
      "apigateway_update_route is for HTTP and WebSocket APIs only.",
    );
  });

  it.each([
    [{ url: "http://x.test" }, { integration: "http", url: "http://x.test" }],
    [{ function: "todo" }, { integration: "lambda", functionArn: FUNCTION_ARN }],
    [{ path: "/new" }, { routeKey: "GET /new" }],
  ])("points a route at what is sent: %j", async (change, expected) => {
    const { seen, record } = calls();
    const result = await writeRun(
      "apigateway_update_route",
      { api: "http1", route: "r1", ...change },
      { listRoutes: async () => ROUTE_ROWS, updateRoute: record("updateRoute", { failures: [] }) },
    );

    expect(result.isError, result.content[0].text).toBeFalsy();
    expect(seen.updateRoute[3]).toMatchObject(expected);
  });

  it.each([
    [{ function: "todo", url: "http://x.test" }, "Send function or url, not both."],
    [
      { isDefault: true, path: "/x" },
      "$default takes every request: send isDefault, or method and path.",
    ],
  ])("refuses %j instead of dropping a field", async (change, message) => {
    const { seen, record } = calls();
    await failsWith(
      writeRun(
        "apigateway_update_route",
        { api: "http1", route: "r1", ...change },
        { listRoutes: async () => ROUTE_ROWS, updateRoute: record("updateRoute") },
      ),
      message,
    );
    expect(seen).not.toHaveProperty("updateRoute");
  });

  it("refuses the fields of another API, authorizer or integration type", async () => {
    expect(
      messagesOf("apigateway_update_route", {
        api: "http1",
        route: "r1",
        integration: "lambda",
        url: "http://x.test",
      }),
    ).toEqual(["Set integration to http to use url."]);

    const { seen, record } = calls();
    await failsWith(
      writeRun("apigateway_update_api", { api: "http1", routeSelection: "$request.body.x" }),
      "routeSelection is for WebSocket APIs only.",
    );
    await failsWith(
      writeRun("apigateway_create_route", {
        api: "http1",
        method: "GET",
        path: "/x",
        twoWay: true,
      }),
      "twoWay is for WebSocket APIs only.",
    );
    await failsWith(
      writeRun(
        "apigateway_create_authorizer",
        {
          api: "http1",
          name: "a",
          type: "JWT",
          issuer: "https://i",
          audience: ["a"],
          function: "f",
        },
        { createAuthorizer: record("createAuthorizer") },
      ),
      "Set type to TOKEN or REQUEST to use function.",
    );
    expect(seen).not.toHaveProperty("createAuthorizer");
  });

  it("keeps an integration the console can't edit", async () => {
    const lockedRoute = { id: "r3", key: "GET /iac", twoWay: false, integrationType: "MOCK" };
    const update = (input: object) =>
      writeRun("apigateway_update_route", input, {
        listRoutes: async () => [
          lockedRoute,
          {
            id: "r4",
            key: "$default",
            twoWay: true,
            integrationType: "AWS_PROXY",
            integrationUri: LAMBDA_ARN,
          },
        ],
        updateRoute: async () => ({ failures: [] }),
      });

    await failsWith(update({ api: "http1", route: "r3", function: "todo" }), LOCKED_INTEGRATION);
  });

  it("refuses the route-key fields of the other API type, without calling the core", async () => {
    const { seen, record } = calls();
    const overrides = {
      listRoutes: async () => ROUTE_ROWS,
      createRoute: record("createRoute"),
      updateRoute: record("updateRoute"),
    };
    const httpMessage = "HTTP APIs take method and path, or isDefault.";
    const webSocketMessage = "WebSocket APIs take routeKey.";

    await failsWith(
      writeRun("apigateway_create_route", { api: "http1", routeKey: "$default" }, overrides),
      httpMessage,
    );
    await failsWith(
      writeRun("apigateway_update_route", { api: "http1", route: "r1", routeKey: "x" }, overrides),
      httpMessage,
    );
    for (const field of [{ method: "GET" }, { path: "/x" }, { isDefault: true }]) {
      await failsWith(
        writeRun("apigateway_create_route", { api: "ws1", routeKey: "x", ...field }, overrides),
        webSocketMessage,
      );
      await failsWith(
        writeRun("apigateway_update_route", { api: "ws1", route: "r1", ...field }, overrides),
        webSocketMessage,
      );
    }

    expect(seen).not.toHaveProperty("createRoute");
    expect(seen).not.toHaveProperty("updateRoute");
  });

  it("describes the route tools with the reply and two-way notes", () => {
    expect(tool("apigateway_create_route").description).toContain(SELECTION_EXPRESSION_REPLIES);
    expect(tool("apigateway_update_route").description).toContain(SELECTION_EXPRESSION_REPLIES);
    expect(tool("apigateway_update_route").description).toContain(agentText(TWO_WAY_LOCKED));
  });

  it("creates an authorizer: lists joined for the form, user pool ARN to ID, type per API", async () => {
    const { seen } = calls();
    const create = (input: object) =>
      writeRun("apigateway_create_authorizer", input, {
        createAuthorizer: async (...args: unknown[]) => {
          seen.createAuthorizer = args;
          return { authorizerId: "auth9", failures: [] };
        },
      });

    const jwt = await create({
      api: "http1",
      name: "fresh",
      type: "JWT",
      issuer: "https://issuer.example",
      audience: ["a", "b"],
      identityNames: ["Authorization"],
    });
    expect(seen.createAuthorizer).toEqual([
      { version: "v2", apiId: "http1" },
      "HTTP",
      expect.objectContaining({
        type: "JWT",
        audience: ["a", "b"],
        identityNames: ["Authorization"],
        issuer: "https://issuer.example",
      }),
    ]);
    expect(jwt.structuredContent).toMatchObject({ authorizer: "auth9" });

    await create({ api: "rest1", name: "mine", type: "COGNITO_USER_POOLS", userPool: POOL_ARN });
    expect(seen.createAuthorizer).toEqual([
      { version: "v1", apiId: "rest1" },
      "REST",
      expect.objectContaining({ poolId: "us-east-1_abc", identityNames: ["Authorization"] }),
    ]);

    await create({
      api: "rest1",
      name: "mine",
      type: "COGNITO_USER_POOLS",
      userPool: "us-east-1_xyz",
    });
    expect(seen.createAuthorizer).toEqual([
      expect.anything(),
      "REST",
      expect.objectContaining({ poolId: "us-east-1_xyz" }),
    ]);

    await create({ api: "rest1", name: "lambda", function: "todo" });
    expect(seen.createAuthorizer).toEqual([
      expect.anything(),
      "REST",
      expect.objectContaining({
        type: authorizerFormDefaults("REST").type,
        functionArn: FUNCTION_ARN,
      }),
    ]);

    await failsWith(
      create({ api: "http1", name: "bad", type: "TOKEN", function: "todo" }),
      "HTTP APIs take these authorizer types: REQUEST, JWT.",
    );
    await failsWith(
      create({ api: "rest1", name: "mine", type: "COGNITO_USER_POOLS" }),
      "userPool: Send a valid value for userPool.",
    );
    await failsWith(
      create({ api: "rest1", name: "mine", type: "COGNITO_USER_POOLS", userPool: "nope" }),
      "User pool nope not found: send its ID or ARN.",
    );
    await failsWith(create({ api: "rest1", name: "pool", function: "todo" }), "already exists.");
  });

  it("describes the authorizer tools with the Cognito and issuer notes", () => {
    const { description } = tool("apigateway_create_authorizer");

    expect(description).toContain(staticFlociNoteText(ACCESS_TOKEN_NOTE));
    expect(description).toContain(LOCAL_ISSUER_POPOVER);
  });

  it("updates an authorizer from authorizerFormOf: only the user pool, type locked", async () => {
    const { seen } = calls();
    const update = (input: object, error?: Error) =>
      writeRun("apigateway_update_authorizer", input, {
        updateAuthorizer: async (...args: unknown[]) => {
          if (error) throw error;
          seen.updateAuthorizer = args;
          return { failures: [] };
        },
      });

    const result = await update({ api: "rest1", authorizer: "cog", userPool: "us-east-1_new" });

    expect(seen.updateAuthorizer).toEqual([
      { version: "v1", apiId: "rest1" },
      "REST",
      expect.objectContaining({ id: "cog", type: "COGNITO_USER_POOLS" }),
      expect.objectContaining({
        name: "pool",
        type: "COGNITO_USER_POOLS",
        poolId: "us-east-1_new",
        identityNames: ["Authorization"],
      }),
    ]);
    expect(result.structuredContent).toMatchObject({ authorizer: "cog" });
    await failsWith(
      update({ api: "rest1", authorizer: "cog" }),
      "Send at least one setting to change.",
    );
    await failsWith(
      update({ api: "rest1", authorizer: "nope", name: "x" }),
      "Authorizer nope not found.",
    );
    await failsWith(
      update(
        { api: "rest1", authorizer: "cog", type: "TOKEN", function: "todo" },
        new Error(AUTHORIZER_TYPE_LOCKED),
      ),
      AUTHORIZER_TYPE_LOCKED,
    );
    await failsWith(
      update({ api: "http1", authorizer: "jwt", type: "TOKEN" }),
      "HTTP APIs take these authorizer types: REQUEST, JWT.",
    );
  });

  it("deletes a route or an authorizer, and an authorizer in use is refused by the core", async () => {
    const { seen, record } = calls();
    const overrides = {
      deleteRoute: record("deleteRoute"),
      deleteAuthorizer: record("deleteAuthorizer"),
    };

    expect(
      (await writeRun("apigateway_delete_route", { api: "http1", route: "r1" }, overrides))
        .structuredContent,
    ).toMatchObject({ deleted: "r1" });
    expect(
      (
        await writeRun(
          "apigateway_delete_authorizer",
          { api: "rest1", authorizer: "cog" },
          overrides,
        )
      ).structuredContent,
    ).toMatchObject({ deleted: "cog" });
    expect(seen.deleteRoute).toEqual(["http1", "r1"]);
    expect(seen.deleteAuthorizer).toEqual([{ version: "v1", apiId: "rest1" }, "cog"]);
    await failsWith(
      writeRun(
        "apigateway_delete_authorizer",
        { api: "rest1", authorizer: "cog" },
        {
          deleteAuthorizer: async () => {
            throw new Error("Used by GET /items/{id}.");
          },
        },
      ),
      "Used by GET /items/{id}.",
    );
    await failsWith(
      writeRun("apigateway_delete_route", { api: "rest1", route: "r1" }),
      "apigateway_delete_route is for HTTP and WebSocket APIs only.",
    );
  });
});
