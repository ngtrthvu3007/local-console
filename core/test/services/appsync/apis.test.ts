import { describe, expect, it } from "vitest";
import {
  DefaultAction,
  type DataSource,
  type GraphqlApi,
  type Resolver,
} from "@aws-sdk/client-appsync";
import {
  MILLISECONDS_PER_SECOND,
  NOT_AVAILABLE,
  SECONDS_PER_DAY,
  SECONDS_PER_HOUR,
} from "#shared/constants.ts";
import {
  additionalTypesOf,
  apiKeyExpires,
  authLabel,
  authorizationFormOf,
  authTypesOf,
  baseUpdate,
  dataSourceOptions,
  fieldLabel,
  formOfDataSource,
  formOfFunction,
  formOfResolver,
  functionInput,
  isValidKey,
  localEndpoint,
  lambdaAuthorizerOf,
  managedPoolOf,
  operationsOf,
  parseVariables,
  proxyGraphqlUrl,
  queryAlert,
  readSchema,
  resolverInput,
  resolverRows,
  runtimeLabel,
  schemaErrors,
  schemaTypeNames,
  sdlOfIntrospection,
  tokenExpired,
  usageOf,
  withAuthorization,
} from "#services/appsync/apis.ts";
import {
  API_KEY_DAYS,
  AUTH_LABELS,
  AUTH_TYPES,
  LAMBDA_AUTH_TYPE,
  AUTHORIZATION_LOCKED,
  COGNITO_DEFAULT_ACTION,
  DATA_SOURCE_LOCKED,
  JS_RUNTIME,
  QUERY_ALERTS,
  RESOLVER_KINDS,
  ROOT_TYPES,
  RUNTIME_LABELS,
  RUNTIMES,
  VTL_VERSION,
} from "#services/appsync/constants.ts";
import { API_TABS, appsyncRoutes } from "#services/appsync/paths.ts";

const REGION = "ap-southeast-1";
const GRAPHQL_URI = "http://localhost.floci.io:4566/v1/apis/a1/graphql";
const VARIABLES_ERROR = "Variables must be a JSON object.";
const NOW = Date.UTC(2026, 10, 25, 12);
const NOW_SECONDS = NOW / MILLISECONDS_PER_SECOND;

const pool = (userPoolId: string) => ({ userPoolId, awsRegion: REGION });
const defaultPool = (userPoolId: string) => ({
  ...pool(userPoolId),
  defaultAction: DefaultAction.ALLOW,
});
const cognito = (userPoolId: string, extra = {}) => ({
  authenticationType: AUTH_TYPES.cognito,
  userPoolConfig: { ...pool(userPoolId), ...extra },
});
const token = (payload: object) =>
  ["{}", JSON.stringify(payload)].map((part) => Buffer.from(part).toString("base64url")).join(".") +
  ".signature";

describe("localEndpoint / proxyGraphqlUrl", () => {
  it("puts the GraphQL path on the configured Floci address", () => {
    expect(localEndpoint("http://localhost:4566", GRAPHQL_URI)).toBe(
      "http://localhost:4566/v1/apis/a1/graphql",
    );
    expect(localEndpoint("http://127.0.0.1:4599/ignored", GRAPHQL_URI)).toBe(
      "http://127.0.0.1:4599/v1/apis/a1/graphql",
    );
  });

  it("sends queries through the console proxy", () => {
    expect(proxyGraphqlUrl("/aws", GRAPHQL_URI)).toBe("/aws/v1/apis/a1/graphql");
  });
});

describe("readSchema", () => {
  it("lists object types with root types first, in Query, Mutation, Subscription order", () => {
    const sdl = [
      "type Todo @aws_iam { id: ID! at: AWSDateTime }",
      'type Subscription { onAdd: Todo @aws_subscribe(mutations: ["addTodo"]) }',
      "input TodoInput { title: String }",
      "enum Status { OPEN }",
      "type Mutation { addTodo(input: TodoInput): Todo }",
      "type Query { getTodo(id: ID!): Todo @aws_api_key }",
    ].join("\n");
    expect(readSchema(sdl)).toEqual([
      { name: ROOT_TYPES[0], fields: ["getTodo"] },
      { name: ROOT_TYPES[1], fields: ["addTodo"] },
      { name: ROOT_TYPES[2], fields: ["onAdd"] },
      { name: "Todo", fields: ["id", "at"] },
    ]);
  });

  it("returns null for SDL that doesn't parse", () => {
    expect(readSchema("type {")).toBeNull();
    expect(readSchema("type Query { a: Unknown }")).toBeNull();
  });
});

describe("sdlOfIntrospection", () => {
  const sdl = "type Query { a: String }";

  it("unwraps the SDL Floci sends in JSON", () => {
    expect(sdlOfIntrospection(JSON.stringify({ schema: { definition: sdl } }))).toBe(sdl);
  });

  it.each([sdl, '{"other":1}', '{"schema":{}}', '{"schema":{"definition":42}}', "null"])(
    "returns %j as is",
    (text) => {
      expect(sdlOfIntrospection(text)).toBe(text);
    },
  );
});

describe("operationsOf", () => {
  it("lists named and anonymous operations with their kind, skipping fragments", () => {
    expect(
      operationsOf("query A { a } fragment F on Todo { id } mutation { b } subscription S { c }"),
    ).toEqual([
      { name: "A", kind: "query" },
      { name: undefined, kind: "mutation" },
      { name: "S", kind: "subscription" },
    ]);
  });

  it("returns nothing for a document that doesn't parse", () => {
    expect(operationsOf("query {")).toEqual([]);
    expect(operationsOf("")).toEqual([]);
  });
});

describe("parseVariables", () => {
  it("reads an empty text as no variables", () => {
    expect(parseVariables("")).toEqual({ value: {} });
    expect(parseVariables(" \n ")).toEqual({ value: {} });
  });

  it("parses a JSON object", () => {
    expect(parseVariables(' { "id": "1" } ')).toEqual({ value: { id: "1" } });
  });

  it.each(["[1]", "null", "42", '"x"'])("rejects the non-object %j", (text) => {
    expect(parseVariables(text)).toEqual({ error: VARIABLES_ERROR });
  });

  it("reports invalid JSON", () => {
    expect(parseVariables("{").error).toMatch(/^Invalid JSON: /);
  });
});

describe("schemaErrors", () => {
  const details = (codeErrors?: { value?: string }[]) => JSON.stringify({ detail: { codeErrors } });

  it("returns nothing without details", () => {
    expect(schemaErrors(undefined)).toEqual([]);
    expect(schemaErrors("")).toEqual([]);
  });

  it("lists each code error without Floci's line numbers, skipping empty ones", () => {
    expect(
      schemaErrors(
        details([
          { value: "Unknown type Foo [@28:1]" },
          {},
          { value: "" },
          { value: "Bad [@1:2] and [@3:4] here" },
        ]),
      ),
    ).toEqual(["Unknown type Foo", "Bad and here"]);
  });

  it("falls back to the raw details when there is no message to show", () => {
    const empty = details([{}]);
    const none = details(undefined);
    expect(schemaErrors(empty)).toEqual([empty]);
    expect(schemaErrors(none)).toEqual([none]);
    expect(schemaErrors("{}")).toEqual(["{}"]);
    expect(schemaErrors("null")).toEqual(["null"]);
    expect(schemaErrors("boom")).toEqual(["boom"]);
  });
});

describe("resolverRows", () => {
  it("lists every field of every object type, root types first, then resolvers gone from the schema", () => {
    const getTodo = { typeName: "Query", fieldName: "getTodo", dataSourceName: "todos" };
    const owner = { typeName: "Todo", fieldName: "owner", dataSourceName: "users" };
    const gone = { typeName: "Query", fieldName: "gone" };
    const unnamed = { typeName: "Todo" };
    const rows = resolverRows(
      [
        { name: "Query", fields: ["getTodo", "listTodos"] },
        { name: "Todo", fields: ["id", "owner"] },
        { name: "Comment", fields: ["id"] },
      ],
      [getTodo, owner, gone, unnamed, { typeName: "Other", fieldName: "x" }],
    );
    expect(rows).toEqual([
      { typeName: "Query", fieldName: "getTodo", resolver: getTodo, notInSchema: false },
      { typeName: "Query", fieldName: "listTodos", resolver: undefined, notInSchema: false },
      { typeName: "Query", fieldName: "gone", resolver: gone, notInSchema: true },
      { typeName: "Todo", fieldName: "id", resolver: undefined, notInSchema: false },
      { typeName: "Todo", fieldName: "owner", resolver: owner, notInSchema: false },
      { typeName: "Todo", fieldName: "", resolver: unnamed, notInSchema: true },
      { typeName: "Comment", fieldName: "id", resolver: undefined, notInSchema: false },
    ]);
  });

  it("lists the fields of a type without resolvers", () => {
    expect(resolverRows([{ name: "Foo", fields: ["x"] }], [])).toEqual([
      { typeName: "Foo", fieldName: "x", resolver: undefined, notInSchema: false },
    ]);
  });

  it("keeps one row per resolver when the schema can't be read", () => {
    const resolver = { typeName: "Query", fieldName: "a" };
    expect(resolverRows(null, [resolver])).toEqual([
      { typeName: "Query", fieldName: "a", resolver, notInSchema: false },
    ]);
  });

  it("returns no rows without types", () => {
    expect(resolverRows([], [{ typeName: "Query", fieldName: "a" }])).toEqual([]);
  });
});

describe("resolverInput / formOfResolver", () => {
  const form = {
    kind: RESOLVER_KINDS.unit,
    dataSourceName: "todos",
    functionIds: ["f1"],
    runtime: RUNTIMES.js,
    code: "js code",
    request: "req",
    response: "res",
  };

  it("sends a unit JS resolver with its data source and code", () => {
    expect(resolverInput(form, "Query", "getTodo")).toEqual({
      typeName: "Query",
      fieldName: "getTodo",
      kind: RESOLVER_KINDS.unit,
      dataSourceName: "todos",
      runtime: JS_RUNTIME,
      code: "js code",
    });
  });

  it("sends a pipeline resolver with its non-empty functions and VTL templates", () => {
    expect(
      resolverInput(
        {
          ...form,
          kind: RESOLVER_KINDS.pipeline,
          functionIds: ["f2", "", "f1"],
          runtime: RUNTIMES.vtl,
        },
        "Mutation",
        "addTodo",
      ),
    ).toEqual({
      typeName: "Mutation",
      fieldName: "addTodo",
      kind: RESOLVER_KINDS.pipeline,
      pipelineConfig: { functions: ["f2", "f1"] },
      requestMappingTemplate: "req",
      responseMappingTemplate: "res",
    });
  });

  it("reads a JS pipeline resolver back into the form", () => {
    expect(
      formOfResolver({
        kind: RESOLVER_KINDS.pipeline,
        pipelineConfig: { functions: ["f1"] },
        runtime: JS_RUNTIME,
        code: "js code",
      }),
    ).toEqual({
      kind: RESOLVER_KINDS.pipeline,
      dataSourceName: "",
      functionIds: ["f1"],
      runtime: RUNTIMES.js,
      code: "js code",
      request: "",
      response: "",
    });
  });

  it("reads a JS resolver with its code emptied as VTL, as Floci runs it", () => {
    const resolver = { runtime: JS_RUNTIME, code: "", requestMappingTemplate: "REQ" };
    expect(formOfResolver(resolver)).toMatchObject({ runtime: RUNTIMES.vtl, request: "REQ" });
    expect(runtimeLabel(resolver)).toBe(RUNTIME_LABELS.vtl);
  });

  it("reads a resolver without kind or runtime as a unit VTL resolver", () => {
    expect(formOfResolver({ dataSourceName: "todos", requestMappingTemplate: "req" })).toEqual({
      kind: RESOLVER_KINDS.unit,
      dataSourceName: "todos",
      functionIds: [],
      runtime: RUNTIMES.vtl,
      code: "",
      request: "req",
      response: "",
    });
    expect(
      formOfResolver({
        kind: RESOLVER_KINDS.unit,
        runtime: { name: undefined, runtimeVersion: "1" },
      }),
    ).toMatchObject({ kind: RESOLVER_KINDS.unit, runtime: RUNTIMES.vtl });
  });
});

describe("functionInput / formOfFunction", () => {
  const form = {
    name: " save ",
    dataSourceName: "todos",
    runtime: RUNTIMES.vtl,
    code: "",
    request: "req",
    response: "res",
  };

  it("sends a VTL function with the VTL version and trimmed name", () => {
    expect(functionInput(form)).toEqual({
      name: "save",
      dataSourceName: "todos",
      functionVersion: VTL_VERSION,
      requestMappingTemplate: "req",
      responseMappingTemplate: "res",
    });
  });

  it("sends a JS function without a function version", () => {
    expect(functionInput({ ...form, runtime: RUNTIMES.js, code: "js" })).toEqual({
      name: "save",
      dataSourceName: "todos",
      runtime: JS_RUNTIME,
      code: "js",
    });
  });

  it("reads a function back into the form, empty fields as empty text", () => {
    expect(
      formOfFunction({ name: "save", dataSourceName: "todos", runtime: JS_RUNTIME, code: "js" }),
    ).toEqual({
      name: "save",
      dataSourceName: "todos",
      runtime: RUNTIMES.js,
      code: "js",
      request: "",
      response: "",
    });
    expect(formOfFunction({})).toEqual({
      name: "",
      dataSourceName: "",
      runtime: RUNTIMES.vtl,
      code: "",
      request: "",
      response: "",
    });
  });
});

describe("fieldLabel / usageOf", () => {
  it("labels a resolver as Type.field", () => {
    expect(fieldLabel({ typeName: "Query", fieldName: "getTodo" })).toBe("Query.getTodo");
  });

  it("finds who uses each data source and function", () => {
    const resolvers: Resolver[] = [
      { typeName: "Query", fieldName: "getTodo", dataSourceName: "todos" },
      { typeName: "Query", fieldName: "listTodos", dataSourceName: "todos" },
      { typeName: "Mutation", fieldName: "addTodo", pipelineConfig: { functions: ["f1", "f2"] } },
      { typeName: "Mutation", fieldName: "delTodo", pipelineConfig: { functions: ["f1"] } },
      { typeName: "Mutation", fieldName: "noop", pipelineConfig: {} },
    ];
    const usage = usageOf(resolvers, [
      { functionId: "f1", name: "save", dataSourceName: "todos" },
      { functionId: "f2", name: "orphan" },
    ]);
    expect(usage.dataSources).toEqual(
      new Map([["todos", ["Query.getTodo", "Query.listTodos", "function save"]]]),
    );
    expect(usage.functions).toEqual(
      new Map([
        ["f1", ["Mutation.addTodo", "Mutation.delTodo"]],
        ["f2", ["Mutation.addTodo"]],
      ]),
    );
  });

  it("is empty without resolvers and functions", () => {
    expect(usageOf([], [])).toEqual({ dataSources: new Map(), functions: new Map() });
  });
});

describe("baseUpdate", () => {
  it("resends every field UpdateGraphqlApi takes and nothing else", () => {
    const api: GraphqlApi = {
      apiId: "a1",
      name: "shop",
      arn: "arn:aws:appsync:r:0:apis/a1",
      uris: { GRAPHQL: GRAPHQL_URI },
      tags: { team: "web" },
      authenticationType: AUTH_TYPES.cognito,
      userPoolConfig: { ...pool("p1"), defaultAction: DefaultAction.DENY },
      openIDConnectConfig: { issuer: "https://id" },
      lambdaAuthorizerConfig: { authorizerUri: "arn:fn" },
      additionalAuthenticationProviders: [{ authenticationType: AUTH_TYPES.iam }],
      logConfig: { fieldLogLevel: "ALL", cloudWatchLogsRoleArn: "arn:role" },
      xrayEnabled: true,
      introspectionConfig: "DISABLED",
      queryDepthLimit: 5,
      resolverCountLimit: 10,
    };
    const { arn: _arn, uris: _uris, tags: _tags, ...expected } = api;
    expect(baseUpdate(api)).toEqual(expected);
  });
});

describe("managedPoolOf", () => {
  it("prefers the default Cognito pool", () => {
    expect(
      managedPoolOf({
        authenticationType: AUTH_TYPES.cognito,
        userPoolConfig: defaultPool("p1"),
        additionalAuthenticationProviders: [cognito("p2")],
      }),
    ).toBe("p1");
  });

  it("falls back to the first extra Cognito provider", () => {
    expect(
      managedPoolOf({
        additionalAuthenticationProviders: [
          { authenticationType: AUTH_TYPES.iam },
          cognito("p2"),
          cognito("p3"),
        ],
      }),
    ).toBe("p2");
  });

  it("ignores the pool Floci keeps once the default is no longer Cognito", () => {
    const left = { authenticationType: AUTH_TYPES.apiKey, userPoolConfig: defaultPool("old") };
    expect(managedPoolOf(left)).toBeUndefined();

    const extra = { authenticationType: AUTH_TYPES.cognito, userPoolConfig: pool("extra") };
    expect(managedPoolOf({ ...left, additionalAuthenticationProviders: [extra] })).toBe("extra");
  });

  it("is undefined without a Cognito pool", () => {
    expect(managedPoolOf({})).toBeUndefined();
    expect(
      managedPoolOf({
        additionalAuthenticationProviders: [{ authenticationType: AUTH_TYPES.apiKey }],
      }),
    ).toBeUndefined();
    expect(
      managedPoolOf({
        additionalAuthenticationProviders: [{ authenticationType: AUTH_TYPES.cognito }],
      }),
    ).toBeUndefined();
  });
});

describe("lambdaAuthorizerOf", () => {
  const lambda = (authorizerUri: string) => ({
    authenticationType: LAMBDA_AUTH_TYPE,
    lambdaAuthorizerConfig: { authorizerUri },
  });

  it("reads the default or the first extra Lambda provider", () => {
    expect(lambdaAuthorizerOf(lambda("fn-1"))).toBe("fn-1");
    expect(
      lambdaAuthorizerOf({
        authenticationType: AUTH_TYPES.apiKey,
        additionalAuthenticationProviders: [cognito("p1"), lambda("fn-2")],
      }),
    ).toBe("fn-2");
  });

  it("ignores a config left behind by a default that is no longer Lambda", () => {
    expect(
      lambdaAuthorizerOf({ ...lambda("old"), authenticationType: AUTH_TYPES.apiKey }),
    ).toBeUndefined();
  });
});

describe("withAuthorization", () => {
  const base: GraphqlApi = { apiId: "a", name: "shop", authenticationType: AUTH_TYPES.apiKey };

  it("replaces the editable extra providers and keeps the others after them", () => {
    const oidc = {
      authenticationType: "OPENID_CONNECT" as const,
      openIDConnectConfig: { issuer: "https://id" },
    };
    const unknown = { userPoolConfig: pool("x") };
    const update = withAuthorization(
      {
        ...base,
        additionalAuthenticationProviders: [
          oidc,
          { authenticationType: AUTH_TYPES.iam },
          cognito("p1"),
          cognito("p2"),
          unknown,
        ],
      },
      { defaultType: AUTH_TYPES.apiKey, additional: [AUTH_TYPES.iam], region: REGION },
    );
    expect(update).toMatchObject({
      apiId: "a",
      name: "shop",
      authenticationType: AUTH_TYPES.apiKey,
    });
    expect(update.userPoolConfig).toBeUndefined();
    expect(update.additionalAuthenticationProviders).toEqual([
      { authenticationType: AUTH_TYPES.iam },
      oidc,
      cognito("p2"),
      unknown,
    ]);
  });

  it("keeps the extra Cognito config IaC set when the pool stays", () => {
    const current = cognito("p1", { appIdClientRegex: "web.*" });
    const update = withAuthorization(
      { ...base, additionalAuthenticationProviders: [current] },
      {
        defaultType: AUTH_TYPES.apiKey,
        additional: [AUTH_TYPES.cognito],
        userPoolId: "p1",
        region: REGION,
      },
    );
    expect(update.additionalAuthenticationProviders).toEqual([current]);
  });

  it("points the extra Cognito provider at a new pool", () => {
    const update = withAuthorization(
      {
        ...base,
        additionalAuthenticationProviders: [cognito("p1", { appIdClientRegex: "web.*" })],
      },
      {
        defaultType: AUTH_TYPES.apiKey,
        additional: [AUTH_TYPES.cognito],
        userPoolId: "p2",
        region: REGION,
      },
    );
    expect(update.additionalAuthenticationProviders).toEqual([cognito("p2")]);
  });

  it("sends an extra Cognito provider without a pool when none is chosen", () => {
    const update = withAuthorization(base, {
      defaultType: AUTH_TYPES.apiKey,
      additional: [AUTH_TYPES.cognito],
      region: REGION,
    });
    expect(update.additionalAuthenticationProviders).toEqual([
      { authenticationType: AUTH_TYPES.cognito, userPoolConfig: undefined },
    ]);
  });

  it("sets a new Cognito default with the default action", () => {
    const update = withAuthorization(base, {
      defaultType: AUTH_TYPES.cognito,
      additional: [],
      userPoolId: "p1",
      region: REGION,
    });
    expect(update.userPoolConfig).toEqual({ ...pool("p1"), defaultAction: COGNITO_DEFAULT_ACTION });
    expect(update.additionalAuthenticationProviders).toEqual([]);
  });

  it("keeps the default Cognito config when the pool stays and replaces it when the pool changes", () => {
    const api = {
      ...base,
      authenticationType: AUTH_TYPES.cognito,
      userPoolConfig: { ...pool("p1"), defaultAction: DefaultAction.DENY },
    };
    const change = { defaultType: AUTH_TYPES.cognito, additional: [], region: REGION };
    expect(withAuthorization(api, { ...change, userPoolId: "p1" }).userPoolConfig).toEqual(
      api.userPoolConfig,
    );
    expect(withAuthorization(api, { ...change, userPoolId: "p2" }).userPoolConfig).toEqual({
      ...pool("p2"),
      defaultAction: COGNITO_DEFAULT_ACTION,
    });
  });

  it("drops the default pool when the default is not Cognito or no pool is chosen", () => {
    const api = {
      ...base,
      authenticationType: AUTH_TYPES.cognito,
      userPoolConfig: defaultPool("p1"),
    };
    expect(
      withAuthorization(api, {
        defaultType: AUTH_TYPES.iam,
        additional: [],
        userPoolId: "p1",
        region: REGION,
      }).userPoolConfig,
    ).toBeUndefined();
    expect(
      withAuthorization(api, { defaultType: AUTH_TYPES.cognito, additional: [], region: REGION })
        .userPoolConfig,
    ).toBeUndefined();
  });

  it("leaves the default type out of the extra ones", () => {
    const update = withAuthorization(base, {
      defaultType: AUTH_TYPES.iam,
      additional: [AUTH_TYPES.iam, AUTH_TYPES.apiKey],
      region: REGION,
    });
    expect(update.additionalAuthenticationProviders).toEqual([
      { authenticationType: AUTH_TYPES.apiKey },
    ]);
  });

  it("drops the extra provider on the default pool", () => {
    const update = withAuthorization(
      {
        ...base,
        authenticationType: AUTH_TYPES.cognito,
        userPoolConfig: defaultPool("p1"),
        additionalAuthenticationProviders: [cognito("p1"), cognito("p2")],
      },
      { defaultType: AUTH_TYPES.cognito, additional: [], userPoolId: "p1", region: REGION },
    );
    expect(update.additionalAuthenticationProviders).toEqual([cognito("p2")]);
  });
});

describe("authTypesOf", () => {
  it("lists the auth types the console can call, in the API's order", () => {
    expect(
      authTypesOf({
        authenticationType: AUTH_TYPES.iam,
        additionalAuthenticationProviders: [
          { authenticationType: "OPENID_CONNECT" },
          { authenticationType: AUTH_TYPES.apiKey },
          { authenticationType: AUTH_TYPES.cognito },
          { authenticationType: AUTH_TYPES.apiKey },
        ],
      }),
    ).toEqual([AUTH_TYPES.iam, AUTH_TYPES.apiKey, AUTH_TYPES.cognito]);
  });

  it("is empty when the API uses only other types or none", () => {
    expect(authTypesOf({ authenticationType: "AWS_LAMBDA" })).toEqual([]);
    expect(authTypesOf({})).toEqual([]);
  });
});

describe("apiKeyExpires / isValidKey", () => {
  it("rounds the expiry up to a whole hour, in epoch seconds, so the key lasts the days asked", () => {
    expect(apiKeyExpires(7, NOW)).toBe(NOW_SECONDS + 7 * SECONDS_PER_DAY);
    expect(apiKeyExpires(1, NOW + MILLISECONDS_PER_SECOND)).toBe(
      NOW_SECONDS + SECONDS_PER_DAY + SECONDS_PER_HOUR,
    );
  });

  it("rounds the longest expiry down so it stays within the limit", () => {
    expect(apiKeyExpires(API_KEY_DAYS.max, NOW + MILLISECONDS_PER_SECOND)).toBe(
      NOW_SECONDS + API_KEY_DAYS.max * SECONDS_PER_DAY,
    );
  });

  it("treats a key as valid only before it expires", () => {
    expect(isValidKey({ expires: NOW_SECONDS + 1 }, NOW)).toBe(true);
    expect(isValidKey({ expires: NOW_SECONDS }, NOW)).toBe(false);
    expect(isValidKey({ expires: NOW_SECONDS - 1 }, NOW)).toBe(false);
    expect(isValidKey({}, NOW)).toBe(false);
  });
});

describe("authLabel / runtimeLabel", () => {
  it.each(Object.entries(AUTH_LABELS))("labels %s as %s", (type, label) => {
    expect(authLabel(type)).toBe(label);
  });

  it("shows an unknown type as is and a missing one as not available", () => {
    expect(authLabel("SOMETHING_NEW")).toBe("SOMETHING_NEW");
    expect(authLabel("")).toBe(NOT_AVAILABLE);
    expect(authLabel()).toBe(NOT_AVAILABLE);
  });

  it("labels JS, everything else as VTL, and a missing source as not available", () => {
    expect(runtimeLabel({ runtime: JS_RUNTIME })).toBe(RUNTIME_LABELS.js);
    expect(runtimeLabel({ runtime: { name: undefined, runtimeVersion: "1" } })).toBe(
      RUNTIME_LABELS.vtl,
    );
    expect(runtimeLabel({})).toBe(RUNTIME_LABELS.vtl);
    expect(runtimeLabel(undefined)).toBe(NOT_AVAILABLE);
  });
});

describe("dataSourceOptions", () => {
  it("offers each named data source", () => {
    expect(dataSourceOptions([{ name: "todos" }, {}, { name: "" }, { name: "users" }])).toEqual([
      { value: "todos", label: "todos" },
      { value: "users", label: "users" },
    ]);
  });
});

describe("queryAlert", () => {
  it("explains an unauthorized query", () => {
    expect(queryAlert(401, "")).toBe(QUERY_ALERTS.unauthorized);
  });

  it("explains the no-schema 502", () => {
    expect(queryAlert(502, '{"errors":[{"errorType":"GraphQLSchemaException"}]}')).toBe(
      QUERY_ALERTS.noSchema,
    );
  });

  it("leaves other errors to the response", () => {
    expect(queryAlert(502, "Bad gateway")).toBeUndefined();
    expect(queryAlert(500, "GraphQLSchemaException")).toBeUndefined();
    expect(queryAlert(200, "{}")).toBeUndefined();
  });
});

describe("tokenExpired", () => {
  it("is false before the expiry and true from it on", () => {
    expect(tokenExpired(token({ exp: NOW_SECONDS + 60 }), NOW)).toBe(false);
    expect(tokenExpired(token({ exp: NOW_SECONDS }), NOW)).toBe(true);
    expect(tokenExpired(token({ exp: NOW_SECONDS - 1 }), NOW)).toBe(true);
  });

  it("treats a token without expiry or one that doesn't decode as expired", () => {
    expect(tokenExpired(token({ sub: "u1" }), NOW)).toBe(true);
    expect(tokenExpired("garbage", NOW)).toBe(true);
    expect(tokenExpired("a.b.c", NOW)).toBe(true);
  });
});

describe("schemaTypeNames", () => {
  it("lists the types, or the two root types to look at when the schema can't be read", () => {
    expect(schemaTypeNames([{ name: "Todo", fields: ["id"] }])).toEqual(["Todo"]);
    expect(schemaTypeNames(null)).toEqual(["Query", "Mutation"]);
  });
});

describe("formOfDataSource", () => {
  it.each([
    [
      { name: "t", type: "AMAZON_DYNAMODB", dynamodbConfig: { tableName: "todos" } },
      { tableName: "todos" },
    ],
    [
      { name: "f", type: "AWS_LAMBDA", lambdaConfig: { lambdaFunctionArn: "arn:f" } },
      { functionArn: "arn:f" },
    ],
    [{ name: "n", type: "NONE", description: "d" }, { description: "d" }],
  ])("fills the form from %j", (dataSource, filled) => {
    expect(formOfDataSource(dataSource as DataSource)).toEqual({
      name: dataSource.name,
      type: dataSource.type,
      tableName: "",
      functionArn: "",
      description: "",
      ...filled,
    });
  });

  it("refuses a type the form doesn't edit", () => {
    expect(() => formOfDataSource({ name: "h", type: "HTTP" })).toThrow(DATA_SOURCE_LOCKED);
  });
});

describe("additionalTypesOf / authorizationFormOf", () => {
  const api = (authenticationType: GraphqlApi["authenticationType"]): GraphqlApi => ({
    authenticationType,
    additionalAuthenticationProviders: [
      { authenticationType: "AWS_IAM" },
      { authenticationType: "OPENID_CONNECT" },
    ],
  });

  it("leaves out the default and the types the console doesn't edit", () => {
    expect(additionalTypesOf(api("API_KEY"))).toEqual(["AWS_IAM"]);
    expect(authorizationFormOf(api("API_KEY"))).toEqual({
      defaultType: "API_KEY",
      additional: ["AWS_IAM"],
      userPoolId: "",
    });
  });

  it("refuses an API whose default the console doesn't edit", () => {
    expect(() => authorizationFormOf(api("OPENID_CONNECT"))).toThrow(AUTHORIZATION_LOCKED);
  });
});

describe("appsyncRoutes", () => {
  it("builds routes", () => {
    expect(appsyncRoutes.api("a1", API_TABS.schema)).toBe("/appsync/apis/a1");
    expect(appsyncRoutes.api("a1", API_TABS.dataSources)).toBe("/appsync/apis/a1?tab=data-sources");
    expect(appsyncRoutes.resolver("a1", "Query", "getTodo")).toBe(
      "/appsync/apis/a1/resolvers/Query/getTodo",
    );
    expect(appsyncRoutes.function("a1", "f1")).toBe("/appsync/apis/a1/functions/f1");
    expect(appsyncRoutes.createFunction("a1")).toBe("/appsync/apis/a1/functions/create");
  });
});
