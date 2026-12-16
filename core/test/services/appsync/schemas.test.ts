import { describe, expect, it } from "vitest";
import {
  API_KEY_DAYS,
  API_NAME_MAX_LENGTH,
  AUTH_TYPES,
  DATA_SOURCE_TYPES,
  RESOLVER_KINDS,
  RUNTIMES,
} from "#services/appsync/constants.ts";
import {
  apiKeySchema,
  authorizationSchema,
  createApiSchema,
  dataSourceSchema,
  functionSchema,
  renameSchema,
  resolverSchema,
} from "#services/appsync/schemas.ts";

const POOL_ERROR = { path: "userPoolId", message: "Choose a user pool." };
const API_NAME_PATTERN_ERROR = "Use letters, numbers, spaces, _ and -.";
const RESOURCE_NAME_PATTERN_ERROR = "Use letters, numbers and _.";
const NAME_USED_ERROR = "This name is already used.";
const CODE_ERROR = { path: "code", message: "Enter the code." };
const REQUEST_ERROR = { path: "request", message: "Enter the request template." };

const issues = (result: { error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
  result.error?.issues.map(({ path, message }) => ({ path: path.join("."), message })) ?? [];

describe("renameSchema", () => {
  it("accepts letters, numbers, spaces, _ and - up to the limit, trimmed", () => {
    expect(renameSchema.parse({ name: " todo api_1-x " }).name).toBe("todo api_1-x");
    expect(renameSchema.safeParse({ name: "a".repeat(API_NAME_MAX_LENGTH) }).success).toBe(true);
  });

  it("needs a name", () => {
    expect(issues(renameSchema.safeParse({ name: "  " }))).toEqual([
      { path: "name", message: "Enter a name." },
      { path: "name", message: API_NAME_PATTERN_ERROR },
    ]);
  });

  it("rejects a name over the limit", () => {
    expect(issues(renameSchema.safeParse({ name: "a".repeat(API_NAME_MAX_LENGTH + 1) }))).toEqual([
      { path: "name", message: `Use at most ${API_NAME_MAX_LENGTH} characters.` },
    ]);
  });

  it.each(["todo.api", "todo/api", "tôdô"])("rejects the name %j", (name) => {
    expect(issues(renameSchema.safeParse({ name }))).toEqual([
      { path: "name", message: API_NAME_PATTERN_ERROR },
    ]);
  });
});

describe("createApiSchema", () => {
  const api = { name: "shop", authType: AUTH_TYPES.apiKey, userPoolId: "" };

  it("needs a user pool only for Cognito", () => {
    expect(createApiSchema.safeParse(api).success).toBe(true);
    expect(createApiSchema.safeParse({ ...api, authType: AUTH_TYPES.iam }).success).toBe(true);
    expect(
      createApiSchema.safeParse({ ...api, authType: AUTH_TYPES.cognito, userPoolId: "p1" }).success,
    ).toBe(true);
    expect(issues(createApiSchema.safeParse({ ...api, authType: AUTH_TYPES.cognito }))).toEqual([
      POOL_ERROR,
    ]);
  });

  it("rejects an auth type the console doesn't set", () => {
    expect(createApiSchema.safeParse({ ...api, authType: "OPENID_CONNECT" }).success).toBe(false);
  });

  it("checks the name like a rename", () => {
    expect(issues(createApiSchema.safeParse({ ...api, name: "a.b" }))).toEqual([
      { path: "name", message: API_NAME_PATTERN_ERROR },
    ]);
  });
});

describe("authorizationSchema", () => {
  const change = { defaultType: AUTH_TYPES.apiKey, additional: [AUTH_TYPES.iam], userPoolId: "" };

  it("accepts auth without Cognito and no pool", () => {
    expect(authorizationSchema.parse(change)).toEqual(change);
    expect(authorizationSchema.safeParse({ ...change, additional: [] }).success).toBe(true);
  });

  it("needs a pool when Cognito is the default or an extra type", () => {
    expect(
      issues(authorizationSchema.safeParse({ ...change, defaultType: AUTH_TYPES.cognito })),
    ).toEqual([POOL_ERROR]);
    expect(
      issues(authorizationSchema.safeParse({ ...change, additional: [AUTH_TYPES.cognito] })),
    ).toEqual([POOL_ERROR]);
    expect(
      authorizationSchema.safeParse({
        ...change,
        additional: [AUTH_TYPES.cognito],
        userPoolId: "p1",
      }).success,
    ).toBe(true);
  });

  it("rejects an unknown auth type", () => {
    expect(authorizationSchema.safeParse({ ...change, additional: ["AWS_LAMBDA"] }).success).toBe(
      false,
    );
  });
});

describe("apiKeySchema", () => {
  const dayError = `Enter a whole number from ${API_KEY_DAYS.min} to ${API_KEY_DAYS.max} days.`;

  it("trims the description and turns days into a number", () => {
    expect(apiKeySchema.parse({ description: " ci ", days: String(API_KEY_DAYS.max) })).toEqual({
      description: "ci",
      days: API_KEY_DAYS.max,
    });
    expect(apiKeySchema.parse({ description: "", days: API_KEY_DAYS.min }).days).toBe(
      API_KEY_DAYS.min,
    );
  });

  it.each(["", "0", String(API_KEY_DAYS.max + 1), "1.5"])("rejects %j days", (days) => {
    expect(issues(apiKeySchema.safeParse({ description: "", days }))).toEqual([
      { path: "days", message: dayError },
    ]);
  });
});

describe("dataSourceSchema", () => {
  const source = {
    name: "todos",
    type: DATA_SOURCE_TYPES.none,
    tableName: "",
    functionArn: "",
    description: " d ",
  };

  it("accepts a new name and trims name and description", () => {
    expect(dataSourceSchema(["users"]).parse({ ...source, name: " todos " })).toEqual({
      ...source,
      description: "d",
    });
  });

  it("needs a name of letters, numbers and _ that isn't used yet", () => {
    expect(issues(dataSourceSchema([]).safeParse({ ...source, name: "" }))).toEqual([
      { path: "name", message: "Enter a name." },
      { path: "name", message: RESOURCE_NAME_PATTERN_ERROR },
    ]);
    expect(issues(dataSourceSchema([]).safeParse({ ...source, name: "my-ds" }))).toEqual([
      { path: "name", message: RESOURCE_NAME_PATTERN_ERROR },
    ]);
    expect(issues(dataSourceSchema(["todos"]).safeParse({ ...source, name: " todos " }))).toEqual([
      { path: "name", message: NAME_USED_ERROR },
    ]);
  });

  it("needs a table for DynamoDB", () => {
    const dynamodb = { ...source, type: DATA_SOURCE_TYPES.dynamodb };
    expect(issues(dataSourceSchema([]).safeParse(dynamodb))).toEqual([
      { path: "tableName", message: "Choose a table." },
    ]);
    expect(dataSourceSchema([]).safeParse({ ...dynamodb, tableName: "t" }).success).toBe(true);
  });

  it("needs a function for Lambda", () => {
    const lambda = { ...source, type: DATA_SOURCE_TYPES.lambda };
    expect(issues(dataSourceSchema([]).safeParse(lambda))).toEqual([
      { path: "functionArn", message: "Choose a function." },
    ]);
    expect(dataSourceSchema([]).safeParse({ ...lambda, functionArn: "arn:fn" }).success).toBe(true);
  });

  it("rejects a type the form doesn't edit", () => {
    expect(dataSourceSchema([]).safeParse({ ...source, type: "HTTP" }).success).toBe(false);
  });
});

describe("resolverSchema", () => {
  const unit = {
    kind: RESOLVER_KINDS.unit,
    dataSourceName: "todos",
    functionIds: [],
    runtime: RUNTIMES.js,
    code: "code",
    request: "",
    response: "",
  };
  const pipeline = {
    ...unit,
    kind: RESOLVER_KINDS.pipeline,
    dataSourceName: "",
    functionIds: ["f1"],
  };

  it("accepts a JS unit resolver and a VTL one with both templates", () => {
    const vtl = { ...unit, runtime: RUNTIMES.vtl, code: "", request: "{}", response: "x" };
    expect(resolverSchema.safeParse(unit).success).toBe(true);
    expect(resolverSchema.safeParse(vtl).success).toBe(true);
    expect(issues(resolverSchema.safeParse({ ...vtl, response: " " }))).toEqual([
      { path: "response", message: "Enter the response template." },
    ]);
  });

  it("needs code for JS and a request template for VTL", () => {
    expect(issues(resolverSchema.safeParse({ ...unit, code: " \n " }))).toEqual([CODE_ERROR]);
    expect(
      issues(
        resolverSchema.safeParse({ ...unit, runtime: RUNTIMES.vtl, request: "  ", response: "x" }),
      ),
    ).toEqual([REQUEST_ERROR]);
  });

  it("needs a data source for a unit resolver", () => {
    expect(issues(resolverSchema.safeParse({ ...unit, dataSourceName: "" }))).toEqual([
      { path: "dataSourceName", message: "Choose a data source." },
    ]);
  });

  it("needs a chosen function for a pipeline resolver, not a data source", () => {
    expect(resolverSchema.safeParse(pipeline).success).toBe(true);
    expect(resolverSchema.safeParse({ ...pipeline, functionIds: ["", "f1"] }).success).toBe(true);
    expect(issues(resolverSchema.safeParse({ ...pipeline, functionIds: ["", ""] }))).toEqual([
      { path: "functionIds", message: "Add a function." },
    ]);
    expect(issues(resolverSchema.safeParse({ ...pipeline, functionIds: [] }))).toEqual([
      { path: "functionIds", message: "Add a function." },
    ]);
  });

  it("reports the code and the kind issues together", () => {
    expect(issues(resolverSchema.safeParse({ ...unit, code: "", dataSourceName: "" }))).toEqual([
      CODE_ERROR,
      { path: "dataSourceName", message: "Choose a data source." },
    ]);
  });

  it("rejects an unknown kind or runtime", () => {
    expect(resolverSchema.safeParse({ ...unit, kind: "BATCH" }).success).toBe(false);
    expect(resolverSchema.safeParse({ ...unit, runtime: "python" }).success).toBe(false);
  });
});

describe("functionSchema", () => {
  const fn = {
    name: "save",
    dataSourceName: "todos",
    runtime: RUNTIMES.vtl,
    code: "",
    request: "{}",
    response: "x",
  };

  it("accepts a new function and trims its name", () => {
    expect(functionSchema(["load"]).parse({ ...fn, name: " save " }).name).toBe("save");
  });

  it("checks the name like a data source name", () => {
    expect(issues(functionSchema([]).safeParse({ ...fn, name: "save-1" }))).toEqual([
      { path: "name", message: RESOURCE_NAME_PATTERN_ERROR },
    ]);
    expect(issues(functionSchema(["save"]).safeParse(fn))).toEqual([
      { path: "name", message: NAME_USED_ERROR },
    ]);
  });

  it("needs a data source", () => {
    expect(issues(functionSchema([]).safeParse({ ...fn, dataSourceName: "" }))).toEqual([
      { path: "dataSourceName", message: "Choose a data source." },
    ]);
  });

  it("needs code for JS and a request template for VTL", () => {
    expect(issues(functionSchema([]).safeParse({ ...fn, request: "" }))).toEqual([REQUEST_ERROR]);
    expect(issues(functionSchema([]).safeParse({ ...fn, runtime: RUNTIMES.js }))).toEqual([
      CODE_ERROR,
    ]);
    expect(functionSchema([]).safeParse({ ...fn, runtime: RUNTIMES.js, code: "c" }).success).toBe(
      true,
    );
  });
});
