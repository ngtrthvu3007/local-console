import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  ApiKey,
  DataSource,
  FunctionConfiguration,
  GraphqlApi,
  Resolver,
} from "@aws-sdk/client-appsync";
import {
  AUTHORIZATION_LOCKED,
  CODE_CHECK_NOTE,
  DATA_SOURCE_LOCKED,
  DELETE_API_NOTE,
  LAMBDA_INVOKE_NOTE,
  SCHEMA_SAVE_NOTE,
  SIGN_IN_UNFINISHED,
  templateFor,
  UNSUPPORTED_AUTH,
  usageOf,
} from "@localconsole/core/appsync";
import { APP_DATA_WARNING, DEFAULT_GROUPS, MCP_MAX_TEXT_CHARS } from "../../src/mcp/constants.ts";
import { APPSYNC_TOOLS } from "../../src/mcp/tools/appsync.ts";
import { agentText } from "../../src/mcp/wording.ts";
import { dataOf, errorTextOf, toolKit } from "./toolKit.ts";

const { tool, namesWith, messagesOf, run: kitRun } = toolKit(APPSYNC_TOOLS);

const ID = "a1";
const DETAIL_PATH = `/appsync/apis/${ID}`;
const SCHEMA =
  "type Query { getTodo(id: ID!): Todo pipe: String } type Mutation { addTodo: Todo } type Todo { id: ID! }";
const JS = { name: "APPSYNC_JS", runtimeVersion: "1.0.0" } as const;
const FUNCTION_ARN = "arn:aws:lambda:us-east-1:000000000000:function:fn";
const EXPIRED = 1_700_000_400;
const VALID = 4_000_000_000;

const API: GraphqlApi = {
  apiId: ID,
  name: "shop",
  arn: "arn:aws:appsync:us-east-1:000000000000:apis/a1",
  authenticationType: "API_KEY",
  additionalAuthenticationProviders: [{ authenticationType: "OPENID_CONNECT" }],
  uris: { GRAPHQL: "http://floci:4566/v1/apis/a1/graphql" },
};

const RESOLVERS: Resolver[] = [
  {
    typeName: "Query",
    fieldName: "getTodo",
    kind: "UNIT",
    dataSourceName: "todos",
    requestMappingTemplate: "REQ",
    responseMappingTemplate: "RES",
  },
  {
    typeName: "Query",
    fieldName: "pipe",
    kind: "PIPELINE",
    pipelineConfig: { functions: ["f1"] },
    runtime: JS,
    code: "PIPE",
  },
  { typeName: "Query", fieldName: "gone", kind: "UNIT", dataSourceName: "none", runtime: JS },
];

const DATA_SOURCES: DataSource[] = [
  { name: "todos", type: "AMAZON_DYNAMODB", dynamodbConfig: { tableName: "t", awsRegion: "x" } },
  { name: "fn", type: "AWS_LAMBDA", lambdaConfig: { lambdaFunctionArn: FUNCTION_ARN } },
  { name: "none", type: "NONE", description: "local" },
  { name: "web", type: "HTTP" },
];

const FUNCTIONS: FunctionConfiguration[] = [
  { functionId: "f1", name: "step", dataSourceName: "none", runtime: JS, code: "STEP" },
];

const KEYS: ApiKey[] = [
  { id: "da2-old", expires: EXPIRED },
  { id: "da2-new", expires: VALID, description: "web" },
];

const POOL = "us-east-1_pool";
const OIDC_API: GraphqlApi = {
  ...API,
  authenticationType: "OPENID_CONNECT",
  additionalAuthenticationProviders: [],
};
const COGNITO_API: GraphqlApi = {
  ...API,
  authenticationType: "AMAZON_COGNITO_USER_POOLS",
  userPoolConfig: { userPoolId: POOL, awsRegion: "us-east-1", defaultAction: "DENY" },
};

interface Options {
  api?: GraphqlApi;
  sdl?: string | null;
  keys?: ApiKey[];
  signInResult?: object;
  setupError?: string;
}

function setup({
  api = API,
  sdl = SCHEMA,
  keys = KEYS,
  signInResult = { kind: "tokens", tokens: { IdToken: "id-token" } },
  setupError,
}: Options = {}) {
  const sent: [string, unknown][] = [];
  const record =
    (name: string, result?: unknown) =>
    async (...args: unknown[]) => {
      sent.push([name, args.length > 1 ? args : args[0]]);
      return result;
    };
  const services = {
    region: "us-east-1",
    flociUrl: "http://floci:4566",
    flociPublicUrl: "http://localhost:4566",
    appsync: {
      listApis: async () => [api, { ...api, apiId: "a2" }],
      getApi: async (id: string) => (id === ID ? api : null),
      getSchema: async () => sdl,
      listResolvers: async (_api: string, types: string[]) =>
        RESOLVERS.filter(({ typeName }) => types.includes(typeName ?? "")),
      listDataSources: async () => DATA_SOURCES,
      listFunctions: async () => FUNCTIONS,
      listApiKeys: async () => keys,
      apiUsage: async () => usageOf(RESOLVERS, FUNCTIONS),
      createApi: record("createApi", { apiId: ID, setupError }),
      updateApi: record("updateApi"),
      deleteApi: record("deleteApi"),
      saveSchema: record("saveSchema"),
      createApiKey: record("createApiKey", "da2-new"),
      deleteApiKey: record("deleteApiKey"),
      saveDataSource: record("saveDataSource"),
      deleteDataSource: record("deleteDataSource"),
      saveFunction: record("saveFunction", "f9"),
      deleteFunction: record("deleteFunction"),
      saveResolver: record("saveResolver"),
      deleteResolver: record("deleteResolver"),
    },
    dynamodb: {
      getTable: async (name: string) => {
        if (name === "nope") throw new Error("Table: nope not found");
        return { TableName: name };
      },
    },
    lambda: {
      getFunction: async (name: string) => {
        if (name.endsWith("nope"))
          throw Object.assign(new Error(name), { name: "ResourceNotFoundException" });
        return { Configuration: { FunctionArn: FUNCTION_ARN } };
      },
    },
    cognito: {
      getUserPool: async (id: string) => {
        if (id !== POOL) throw new Error(`User pool ${id} does not exist.`);
      },
      getClient: async (pool: string, client: string) => ({ UserPoolId: pool, ClientId: client }),
      signIn: record("signIn", signInResult),
    },
  };
  const sentTo = (name: string) => sent.filter(([call]) => call === name).map(([, input]) => input);

  return { services, sent, sentTo };
}

const run = (name: string, input: unknown, services: object = setup().services) =>
  kitRun(`appsync_${name}`, input, services);

const data = (...args: Parameters<typeof run>) => dataOf(run(...args));

const errorOf = (...args: Parameters<typeof run>) => errorTextOf(run(...args));

describe("appsync tools", () => {
  it("lists the tools in the spec order with their annotations, off by default", () => {
    expect(APPSYNC_TOOLS.tools.map(({ name }) => name)).toEqual([
      "appsync_read_api",
      "appsync_run_query",
      "appsync_create_api",
      "appsync_update_api",
      "appsync_delete_api",
      "appsync_update_schema",
      "appsync_put_resolver",
      "appsync_delete_resolver",
      "appsync_put_data_source",
      "appsync_delete_data_source",
      "appsync_create_function",
      "appsync_update_function",
      "appsync_delete_function",
      "appsync_create_api_key",
      "appsync_delete_api_key",
    ]);
    expect(namesWith("readOnlyHint")).toEqual(["appsync_read_api"]);
    expect(namesWith("idempotentHint")).toEqual(["appsync_put_data_source"]);
    expect(namesWith("destructiveHint")).toEqual([
      "appsync_update_api",
      "appsync_delete_api",
      "appsync_update_schema",
      "appsync_put_resolver",
      "appsync_delete_resolver",
      "appsync_delete_data_source",
      "appsync_update_function",
      "appsync_delete_function",
      "appsync_delete_api_key",
    ]);
    expect(DEFAULT_GROUPS).not.toContain(APPSYNC_TOOLS.id);
  });

  it("puts the UI notes in the descriptions", () => {
    const notes = {
      appsync_run_query: APP_DATA_WARNING,
      appsync_delete_api: DELETE_API_NOTE,
      appsync_update_schema: SCHEMA_SAVE_NOTE,
      appsync_put_resolver: agentText(CODE_CHECK_NOTE),
      appsync_put_data_source: LAMBDA_INVOKE_NOTE,
      appsync_create_function: agentText(CODE_CHECK_NOTE),
      appsync_update_function: agentText(CODE_CHECK_NOTE),
    };
    for (const [name, note] of Object.entries(notes))
      expect(tool(name).description).toContain(note);
  });
});

describe("appsync_read_api", () => {
  const read = (input: object, services?: object) => data("read_api", input, services);
  const SUMMARY = {
    api: ID,
    name: "shop",
    authType: "API_KEY",
    endpoint: "http://localhost:4566/v1/apis/a1/graphql",
  };

  it("lists APIs with the endpoint for the dev machine, a page at a time", async () => {
    expect(await read({ method: "list", limit: 1 })).toEqual({ items: [SUMMARY], nextToken: "1" });
  });

  it("gets one with the authorization update_api can replace and both endpoints", async () => {
    const api: GraphqlApi = {
      ...API,
      additionalAuthenticationProviders: [
        { authenticationType: "OPENID_CONNECT" },
        {
          authenticationType: "AMAZON_COGNITO_USER_POOLS",
          userPoolConfig: { userPoolId: "p1", awsRegion: "us-east-1" },
        },
      ],
    };
    expect(await read({ method: "get", api: ID }, setup({ api }).services)).toEqual({
      ...SUMMARY,
      arn: API.arn,
      additional: ["AMAZON_COGNITO_USER_POOLS"],
      userPool: "p1",
      composeEndpoint: "http://floci:4566/v1/apis/a1/graphql",
    });
  });

  it("returns the whole schema, nothing without one, and refuses to cut a long one", async () => {
    expect(await read({ method: "schema", api: ID })).toEqual({ schema: SCHEMA });
    expect(await read({ method: "schema", api: ID }, setup({ sdl: null }).services)).toEqual({});

    const sdl = "#".repeat(MCP_MAX_TEXT_CHARS + 1);
    expect(
      await errorOf("read_api", { method: "schema", api: ID }, setup({ sdl }).services),
    ).toContain(`too large for MCP, use the console: ${DETAIL_PATH}`);
  });

  it("lists the fields with their resolvers, flagging those gone from the schema", async () => {
    expect((await read({ method: "resolvers", api: ID })).items).toEqual([
      {
        typeName: "Query",
        fieldName: "getTodo",
        kind: "UNIT",
        dataSource: "todos",
        runtime: "vtl",
      },
      {
        typeName: "Query",
        fieldName: "pipe",
        kind: "PIPELINE",
        functionIds: ["f1"],
        runtime: "js",
      },
      {
        typeName: "Query",
        fieldName: "gone",
        kind: "UNIT",
        dataSource: "none",
        runtime: "js",
        notInSchema: true,
      },
      { typeName: "Mutation", fieldName: "addTodo" },
    ]);
    expect((await read({ method: "resolvers", api: ID, typeName: "Mutation" })).items).toEqual([
      { typeName: "Mutation", fieldName: "addTodo" },
    ]);
  });

  it("gets one resolver with its code or templates", async () => {
    const one = { method: "resolvers", api: ID, typeName: "Query" };
    expect(await read({ ...one, fieldName: "pipe" })).toMatchObject({
      runtime: "js",
      code: "PIPE",
    });
    const vtl = await read({ ...one, fieldName: "getTodo" });
    expect(vtl).toMatchObject({ runtime: "vtl", request: "REQ", response: "RES" });
    expect(vtl).not.toHaveProperty("code");

    const long = "#".repeat(MCP_MAX_TEXT_CHARS + 1);
    const { services } = setup();
    services.appsync.listResolvers = async () => [{ ...RESOLVERS[1], code: long }];
    expect(await errorOf("read_api", { ...one, fieldName: "pipe" }, services)).toContain(
      "The code is too large for MCP",
    );

    expect(await errorOf("read_api", { ...one, fieldName: "x" })).toBe(
      "Resolver Query.x not found.",
    );
    expect(
      messagesOf("appsync_read_api", { method: "resolvers", api: ID, fieldName: "x" }),
    ).toEqual(["Send typeName with fieldName."]);
  });

  it("lists data sources with the table or function behind them", async () => {
    expect((await read({ method: "data_sources", api: ID })).items).toEqual([
      { dataSource: "todos", type: "AMAZON_DYNAMODB", table: "t" },
      { dataSource: "fn", type: "AWS_LAMBDA", function: FUNCTION_ARN },
      { dataSource: "none", type: "NONE", description: "local" },
      { dataSource: "web", type: "HTTP" },
    ]);
  });

  it("lists functions with the resolvers that run them, or gets one with its code", async () => {
    const step = {
      functionId: "f1",
      name: "step",
      dataSource: "none",
      runtime: "js",
      usedBy: ["Query.pipe"],
    };
    const input = { method: "functions", api: ID };
    expect((await read(input)).items).toEqual([step]);
    expect(await read({ ...input, functionId: "f1" })).toEqual({ ...step, code: "STEP" });
    expect(await errorOf("read_api", { ...input, functionId: "nope" })).toBe(
      "Function nope not found.",
    );
  });

  it("lists API keys with their expiry, marking the expired ones", async () => {
    expect((await read({ method: "api_keys", api: ID })).items).toEqual([
      { apiKey: "da2-old", expires: new Date(EXPIRED * 1000).toISOString(), expired: true },
      { apiKey: "da2-new", expires: new Date(VALID * 1000).toISOString(), description: "web" },
    ]);
  });

  it.each(["get", "schema", "resolvers", "data_sources", "functions", "api_keys"])(
    "names a missing API for %s, where Floci answers with nothing",
    async (method) => {
      expect(await errorOf("read_api", { method, api: "nope" })).toBe("API nope not found.");
    },
  );

  it("needs an API unless it lists", () => {
    expect(messagesOf("appsync_read_api", { method: "schema" })).toEqual([
      'Enter api for method "schema".',
    ]);
  });

  it("links to the page or tab it read", async () => {
    const urlOf = async (input: object) =>
      (await run("read_api", input)).structuredContent?.consoleUrl;

    expect(await urlOf({ method: "list" })).toBe("/appsync/apis");
    expect(await urlOf({ method: "get", api: ID })).toBe(`${DETAIL_PATH}?tab=settings`);
    expect(await urlOf({ method: "resolvers", api: ID })).toBe(DETAIL_PATH);
    expect(
      await urlOf({ method: "resolvers", api: ID, typeName: "Query", fieldName: "pipe" }),
    ).toBe(`${DETAIL_PATH}/resolvers/Query/pipe`);
    expect(await urlOf({ method: "data_sources", api: ID })).toBe(
      `${DETAIL_PATH}?tab=data-sources`,
    );
    expect(await urlOf({ method: "functions", api: ID, functionId: "f1" })).toBe(
      `${DETAIL_PATH}/functions/f1`,
    );
    expect(await urlOf({ method: "api_keys", api: ID })).toBe(`${DETAIL_PATH}?tab=settings`);
  });
});

describe("appsync_create_api", () => {
  it("takes only a name and uses an API key", async () => {
    const { services, sentTo } = setup();
    expect(await data("create_api", { name: "shop" }, services)).toEqual({ api: ID });
    expect(sentTo("createApi")).toEqual([{ name: "shop", authType: "API_KEY", userPoolId: "" }]);
  });

  it("checks the user pool before it creates anything", async () => {
    const { services, sentTo } = setup();
    const cognito = { name: "shop", authType: "AMAZON_COGNITO_USER_POOLS" };
    expect(await errorOf("create_api", { ...cognito, userPool: "nope" }, services)).toBe(
      "User pool nope does not exist.",
    );
    expect(messagesOf("appsync_create_api", cognito)).toEqual(["Choose a user pool."]);
    expect(await errorOf("create_api", { name: "shop", userPool: POOL }, services)).toBe(
      "userPool is for Cognito authorization only.",
    );
    expect(sentTo("createApi")).toEqual([]);

    await data("create_api", { ...cognito, userPool: POOL }, services);
    expect(sentTo("createApi")).toMatchObject([{ userPoolId: POOL }]);
  });

  it("says what is missing on an API that was created", async () => {
    const { services } = setup({ setupError: "schema failed" });
    expect(await data("create_api", { name: "shop" }, services)).toEqual({
      api: ID,
      setupError: "schema failed",
    });
  });
});

describe("appsync_update_api", () => {
  const update = (input: object, services?: object) =>
    data("update_api", { api: ID, ...input }, services);

  it("renames without touching an authorization the console can't edit", async () => {
    const { services, sentTo } = setup({ api: OIDC_API });
    await update({ name: "new" }, services);
    expect(sentTo("updateApi")).toMatchObject([
      { apiId: ID, name: "new", authenticationType: "OPENID_CONNECT" },
    ]);
    expect(await errorOf("update_api", { api: ID, defaultType: "AWS_IAM" }, services)).toBe(
      AUTHORIZATION_LOCKED,
    );
  });

  it("replaces the additional types and keeps the rest", async () => {
    const { services, sentTo } = setup({ api: COGNITO_API });
    await update({ additional: ["AWS_IAM"] }, services);
    expect(sentTo("updateApi")).toMatchObject([
      {
        name: "shop",
        authenticationType: "AMAZON_COGNITO_USER_POOLS",
        userPoolConfig: { userPoolId: POOL, defaultAction: "DENY" },
        additionalAuthenticationProviders: [
          { authenticationType: "AWS_IAM" },
          { authenticationType: "OPENID_CONNECT" },
        ],
      },
    ]);
  });

  it("refuses a user pool that is missing or unused, and an empty change", async () => {
    const { services, sentTo } = setup();
    expect(await errorOf("update_api", { api: ID, userPool: POOL }, services)).toBe(
      "userPool is for Cognito authorization only.",
    );
    const cognito = { api: ID, additional: ["AMAZON_COGNITO_USER_POOLS"], userPool: "nope" };
    expect(await errorOf("update_api", cognito, services)).toBe("User pool nope does not exist.");
    expect(messagesOf("appsync_update_api", { api: ID })).toEqual([
      "Send name, defaultType, additional or userPool.",
    ]);
    expect(sentTo("updateApi")).toEqual([]);
  });
});

describe("appsync_update_schema, delete_api and API keys", () => {
  it("saves the schema whole and passes Floci's errors on", async () => {
    const { services, sentTo } = setup();
    await data("update_schema", { api: ID, schema: SCHEMA }, services);
    expect(sentTo("saveSchema")).toEqual([[ID, SCHEMA]]);

    services.appsync.saveSchema = async () => {
      throw new Error("Unknown type Foo");
    };
    expect(await errorOf("update_schema", { api: ID, schema: "x" }, services)).toBe(
      "Unknown type Foo",
    );
  });

  it("refuses a schema that drops a field which still has a resolver", async () => {
    const { services, sentTo } = setup({
      sdl: "type Query { todos: String gone: String extra: String }",
    });

    expect(
      await errorOf("update_schema", { api: ID, schema: "type Query { todos: String }" }, services),
    ).toBe(
      "Delete these resolvers first with appsync_delete_resolver, or keep their fields in the schema: Query.gone.",
    );
    expect(sentTo("saveSchema")).toEqual([]);

    await data(
      "update_schema",
      { api: ID, schema: "type Query { todos: String gone: String }" },
      services,
    );
    expect(sentTo("saveSchema")).toHaveLength(1);
  });

  it("deletes an API or a key", async () => {
    expect(await data("delete_api", { api: ID })).toEqual({ deleted: ID });
    expect(await data("delete_api_key", { api: ID, apiKey: "da2-old" })).toEqual({
      deleted: "da2-old",
    });
  });

  it("creates a key and returns the expiry Floci kept", async () => {
    const { services, sentTo } = setup();
    expect(await data("create_api_key", { api: ID, days: 1 }, services)).toEqual({
      apiKey: "da2-new",
      expires: new Date(VALID * 1000).toISOString(),
    });
    await data("create_api_key", { api: ID, description: "web" }, services);
    expect(sentTo("createApiKey")).toEqual([
      [ID, { description: "", days: 1 }],
      [ID, { description: "web", days: 7 }],
    ]);
    expect(messagesOf("appsync_create_api_key", { api: ID, days: 0 })).toEqual([
      "Enter a whole number from 1 to 365 days.",
    ]);
  });
});

describe("appsync_run_query", () => {
  afterEach(() => vi.restoreAllMocks());

  function answer(text = '{"data":{"a":1}}', status = 200) {
    const calls: { url: string; headers: Record<string, string>; body: Record<string, unknown> }[] =
      [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      calls.push({
        url: String(url),
        headers: init?.headers as Record<string, string>,
        body: JSON.parse(String(init?.body)),
      });
      return new Response(text, { status });
    });
    return calls;
  }

  const query = (input: object = {}, services?: object) =>
    data("run_query", { api: ID, query: "{ a }", ...input }, services);
  const failing = (input: object = {}, services?: object) =>
    errorOf("run_query", { api: ID, query: "{ a }", ...input }, services);

  it("calls Floci with the first key that still works", async () => {
    const calls = answer();
    expect(await query({ variables: { id: 1 } })).toEqual({
      status: 200,
      ms: expect.any(Number),
      body: { data: { a: 1 } },
      endpoint: "http://localhost:4566/v1/apis/a1/graphql",
    });
    expect(calls).toMatchObject([
      {
        url: "http://floci:4566/v1/apis/a1/graphql",
        headers: { "x-api-key": "da2-new" },
        body: { query: "{ a }", variables: { id: 1 } },
      },
    ]);

    await query({ auth: { type: "API_KEY", apiKey: "da2-mine" } });
    expect(calls[1].headers["x-api-key"]).toBe("da2-mine");
  });

  it("uses the first type it can call when the default is one it can't", async () => {
    const calls = answer();
    const additionalAuthenticationProviders = [{ authenticationType: "AWS_IAM" as const }];
    await query({}, setup({ api: { ...OIDC_API, additionalAuthenticationProviders } }).services);
    expect(calls[0].headers.authorization).toMatch(
      /^AWS4-HMAC-SHA256 .*\/us-east-1\/appsync\/aws4_request/,
    );
  });

  it("signs a Cognito user in and sends the ID token", async () => {
    const calls = answer();
    const { services, sentTo } = setup({ api: COGNITO_API });
    const auth = {
      type: "AMAZON_COGNITO_USER_POOLS",
      client: "c1",
      username: "vu",
      password: "pw",
    };
    await query({ auth }, services);
    expect(sentTo("signIn")).toEqual([
      { client: { UserPoolId: POOL, ClientId: "c1" }, username: "vu", password: "pw" },
    ]);
    expect(calls[0].headers.authorization).toBe("id-token");

    const unfinished = setup({ api: COGNITO_API, signInResult: { kind: "newPassword" } });
    expect(await failing({ auth }, unfinished.services)).toBe(agentText(SIGN_IN_UNFINISHED));
    expect(calls).toHaveLength(1);
  });

  it("says which authorization to use instead of letting Floci answer 401", async () => {
    const calls = answer();
    expect(await failing({ auth: { type: "AWS_IAM" } })).toBe(
      "This API doesn't use AWS_IAM. It uses API_KEY.",
    );
    expect(await failing({}, setup({ api: OIDC_API }).services)).toBe(UNSUPPORTED_AUTH);
    expect(await failing({}, setup({ api: COGNITO_API }).services)).toBe(
      "Send auth with type AMAZON_COGNITO_USER_POOLS, client, username and password.",
    );
    expect(await failing({}, setup({ keys: [KEYS[0]] }).services)).toBe(
      "No valid API key: create one with appsync_create_api_key.",
    );
    expect(calls).toEqual([]);
  });

  it("keeps Floci's answer with a hint, and cuts a long one", async () => {
    answer("nope", 401);
    expect(await query()).toMatchObject({
      status: 401,
      body: "nope",
      alert: expect.stringContaining("Not authorized"),
    });

    answer(JSON.stringify({ data: "x".repeat(MCP_MAX_TEXT_CHARS) }));
    const long = await query();
    expect(long.truncated).toBe(true);
    expect(long.body).toHaveLength(MCP_MAX_TEXT_CHARS);
  });
});

describe("appsync_put_data_source", () => {
  const put = (input: object, services?: object) =>
    data("put_data_source", { api: ID, ...input }, services);
  const failing = (input: object, services?: object) =>
    errorOf("put_data_source", { api: ID, ...input }, services);

  it("creates one on a table, by name or ARN, or on a function", async () => {
    const { services, sentTo } = setup();
    const arn = "arn:aws:dynamodb:us-east-1:000000000000:table/orders";
    expect(await put({ dataSource: "a", table: "orders" }, services)).toEqual({ created: true });
    await put({ dataSource: "b", table: arn }, services);
    await put({ dataSource: "c", type: "AWS_LAMBDA", function: "fn" }, services);
    await put({ dataSource: "d", type: "AWS_LAMBDA", function: FUNCTION_ARN }, services);

    expect(sentTo("saveDataSource")).toMatchObject([
      [ID, { name: "a", type: "AMAZON_DYNAMODB", tableName: "orders", current: undefined }],
      [ID, { name: "b", tableName: "orders" }],
      [ID, { name: "c", type: "AWS_LAMBDA", functionArn: FUNCTION_ARN }],
      [ID, { name: "d", functionArn: FUNCTION_ARN }],
    ]);
  });

  it("refuses a missing table or function, which Floci would save", async () => {
    const { services, sentTo } = setup();
    const missing = `${FUNCTION_ARN}-nope`;
    expect(await failing({ dataSource: "a", table: "nope" }, services)).toBe(
      "Table: nope not found",
    );
    expect(
      await failing({ dataSource: "a", type: "AWS_LAMBDA", function: missing }, services),
    ).toBe(`Function ${missing} not found.`);
    expect(await failing({ dataSource: "a" }, services)).toContain("Choose a table.");
    expect(sentTo("saveDataSource")).toEqual([]);
  });

  it("edits one, keeping what it isn't sent", async () => {
    const { services, sentTo } = setup();
    expect(await put({ dataSource: "todos", description: "x" }, services)).toEqual({
      created: false,
    });
    expect(sentTo("saveDataSource")).toEqual([
      [
        ID,
        {
          name: "todos",
          type: "AMAZON_DYNAMODB",
          tableName: "t",
          functionArn: "",
          description: "x",
          current: DATA_SOURCES[0],
        },
      ],
    ]);
  });

  it("refuses what would be dropped and a type only CDK edits", async () => {
    expect(await failing({ dataSource: "todos", function: "fn" })).toBe(
      "function is for type AWS_LAMBDA only.",
    );
    expect(await failing({ dataSource: "fn", table: "orders" })).toBe(
      "table is for type AMAZON_DYNAMODB only.",
    );
    expect(await failing({ dataSource: "web", description: "x" })).toBe(DATA_SOURCE_LOCKED);
  });
});

describe("appsync_put_resolver", () => {
  const put = (input: object, services?: object) =>
    data("put_resolver", { api: ID, typeName: "Query", ...input }, services);
  const failing = (input: object, services?: object) =>
    errorOf("put_resolver", { api: ID, typeName: "Query", ...input }, services);

  it("creates one with the template of the first data source", async () => {
    const { services, sentTo } = setup();
    expect(await put({ typeName: "Mutation", fieldName: "addTodo" }, services)).toEqual({
      created: true,
      dataSource: "todos",
    });
    expect(sentTo("saveResolver")).toMatchObject([
      [
        ID,
        {
          typeName: "Mutation",
          fieldName: "addTodo",
          form: {
            kind: "UNIT",
            dataSourceName: "todos",
            code: templateFor("AMAZON_DYNAMODB", "js").code,
          },
        },
      ],
    ]);
  });

  it("edits one, keeping its code", async () => {
    const { services, sentTo } = setup();
    expect(await put({ fieldName: "getTodo", dataSource: "none" }, services)).toEqual({
      created: false,
      dataSource: "none",
    });
    expect(sentTo("saveResolver")).toMatchObject([
      [
        ID,
        {
          current: RESOLVERS[0],
          form: { dataSourceName: "none", runtime: "vtl", request: "REQ", response: "RES" },
        },
      ],
    ]);
  });

  it("refuses fields that would be dropped, such as code for a VTL resolver", async () => {
    const { services, sentTo } = setup();
    expect(await failing({ fieldName: "getTodo", code: "NEW" }, services)).toBe(
      "code is for runtime js only.",
    );
    expect(await failing({ fieldName: "pipe", request: "NEW" }, services)).toBe(
      "request is for runtime vtl only.",
    );
    expect(await failing({ fieldName: "pipe", dataSource: "todos" }, services)).toBe(
      "dataSource is for kind UNIT only.",
    );
    expect(await failing({ fieldName: "new", functionIds: ["f1"] }, services)).toBe(
      "functionIds is for kind PIPELINE only.",
    );
    expect(sentTo("saveResolver")).toEqual([]);

    await put({ fieldName: "getTodo", runtime: "js", code: "NEW" }, services);
    expect(sentTo("saveResolver")).toMatchObject([[ID, { form: { runtime: "js", code: "NEW" } }]]);
  });

  it("needs a response template when it switches to VTL", async () => {
    const { services, sentTo } = setup();
    const change = { fieldName: "pipe", runtime: "vtl", request: "{}" };
    expect(await failing(change, services)).toContain("Enter the response template.");
    expect(sentTo("saveResolver")).toEqual([]);
  });

  it("refuses a pipeline step that doesn't exist, which Floci would save", async () => {
    const { services, sentTo } = setup();
    const pipeline = { fieldName: "new", kind: "PIPELINE" };
    expect(await failing({ ...pipeline, functionIds: ["f1", "nope"] }, services)).toBe(
      "Function nope not found.",
    );
    expect(sentTo("saveResolver")).toEqual([]);

    await put({ ...pipeline, functionIds: ["f1"] }, services);
    expect(sentTo("saveResolver")).toMatchObject([[ID, { form: { functionIds: ["f1"] } }]]);
  });
});

describe("a data source that doesn't exist, which Floci saves on an edit", () => {
  it.each([
    ["put_resolver", { typeName: "Query", fieldName: "getTodo" }],
    ["put_resolver", { typeName: "Mutation", fieldName: "addTodo" }],
    ["update_function", { functionId: "f1" }],
  ])("is refused by %s %j", async (name, input) => {
    const { services, sent } = setup();
    expect(await errorOf(name, { api: ID, ...input, dataSource: "nope" }, services)).toBe(
      "Data source nope not found.",
    );
    expect(sent).toEqual([]);
  });
});

describe("appsync_create_function / appsync_update_function", () => {
  it("creates one with the template of its data source", async () => {
    const { services, sentTo } = setup();
    const input = { api: ID, name: "call", dataSource: "fn" };
    expect(await data("create_function", input, services)).toEqual({
      functionId: "f9",
      dataSource: "fn",
    });
    expect(sentTo("saveFunction")).toMatchObject([
      [ID, { form: { name: "call", code: templateFor("AWS_LAMBDA", "js").code } }],
    ]);
    expect(await errorOf("create_function", { api: ID, name: "step" }, services)).toContain(
      "This name is already used.",
    );
    expect(await errorOf("create_function", { ...input, request: "x" }, services)).toBe(
      "request is for runtime vtl only.",
    );
    FUNCTIONS.push({ functionId: "f2", name: "taken" });
    const rename = { api: ID, functionId: "f1", name: "taken" };
    expect(await errorOf("update_function", rename, services)).toContain(
      "This name is already used.",
    );
    FUNCTIONS.pop();
  });

  it("edits one, keeping its code, and refuses fields that would be dropped", async () => {
    const { services, sentTo } = setup();
    const input = { api: ID, functionId: "f1" };
    expect(await data("update_function", { ...input, name: "renamed" }, services)).toEqual({
      functionId: "f1",
    });
    expect(sentTo("saveFunction")).toEqual([
      [
        ID,
        {
          functionId: "f1",
          form: {
            name: "renamed",
            dataSourceName: "none",
            runtime: "js",
            code: "STEP",
            request: "",
            response: "",
          },
        },
      ],
    ]);
    expect(await errorOf("update_function", { ...input, request: "x" }, services)).toBe(
      "request is for runtime vtl only.",
    );
    await data("update_function", { ...input, name: "step", dataSource: "todos" }, services);
    expect(sentTo("saveFunction").at(-1)).toMatchObject([
      ID,
      { form: { dataSourceName: "todos" } },
    ]);
    expect(await errorOf("update_function", { ...input, functionId: "nope" }, services)).toBe(
      "Function nope not found.",
    );
  });
});

describe("deleting a data source, function or resolver", () => {
  it.each([
    ["delete_data_source", { dataSource: "todos" }, "todos"],
    ["delete_function", { functionId: "f1" }, "f1"],
    ["delete_resolver", { typeName: "Query", fieldName: "pipe" }, "Query.pipe"],
  ])("%s returns what it deleted", async (name, input, deleted) => {
    expect(await data(name, { api: ID, ...input })).toEqual({ deleted });
  });
});

describe("write tools on a missing API", () => {
  it.each([
    ["update_api", { name: "x" }],
    ["delete_api", {}],
    ["update_schema", { schema: "x" }],
    ["create_api_key", {}],
    ["delete_api_key", { apiKey: "k" }],
    ["run_query", { query: "{ a }" }],
    ["put_data_source", { dataSource: "a", type: "NONE" }],
    ["delete_data_source", { dataSource: "a" }],
    ["put_resolver", { typeName: "Query", fieldName: "a" }],
    ["delete_resolver", { typeName: "Query", fieldName: "a" }],
    ["create_function", { name: "f" }],
    ["update_function", { functionId: "f1" }],
    ["delete_function", { functionId: "f1" }],
  ])("%s names it", async (name, input) => {
    const { services, sent } = setup();
    expect(await errorOf(name, { api: "nope", ...input }, services)).toBe("API nope not found.");
    expect(sent).toEqual([]);
  });
});
