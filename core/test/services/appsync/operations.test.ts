import { describe, expect, it } from "vitest";
import {
  AppSyncClient,
  NotFoundException,
  type DataSource,
  type FunctionConfiguration,
  type Resolver,
} from "@aws-sdk/client-appsync";
import {
  DATA_SOURCE_TYPE_LOCKED,
  DATA_SOURCE_TYPES,
  QUERY_ALERTS,
  RESOLVER_KIND_LOCKED,
  RESOLVER_KINDS,
  RUNTIMES,
} from "#services/appsync/constants.ts";
import { createAppSyncService } from "#services/appsync/service.ts";

const REGION = "ap-southeast-1";
const SCHEMA = "type Query { a: Todo p: Todo } type Todo { author: String }";
const UNREADABLE = "type Query {";

interface Fake {
  sdl?: string | null;
  resolvers?: Resolver[];
  functions?: FunctionConfiguration[];
}

function setup({ sdl = SCHEMA, resolvers = [], functions = [] }: Fake = {}) {
  const sent: { name: string; input: Record<string, any> }[] = [];
  const client = new AppSyncClient({ region: REGION });
  client.send = (async (command: {
    constructor: { name: string };
    input: Record<string, unknown>;
  }) => {
    const { name } = command.constructor;
    sent.push({ name, input: command.input });

    if (name === "GetIntrospectionSchemaCommand") {
      if (sdl === null)
        throw new NotFoundException({ message: "none", $metadata: { httpStatusCode: 404 } });
      return { schema: new TextEncoder().encode(sdl) };
    }
    if (name === "ListResolversCommand")
      return {
        resolvers: resolvers.filter(({ typeName }) => typeName === command.input.typeName),
      };
    if (name === "ListFunctionsCommand") return { functions };
    return {};
  }) as unknown as typeof client.send;

  const inputOf = (name: string) => sent.find((item) => item.name === name)?.input;

  return { service: createAppSyncService(client, { region: REGION }), sent, inputOf };
}

const USED: Fake = {
  resolvers: [
    { typeName: "Query", fieldName: "a", dataSourceName: "todos" },
    { typeName: "Query", fieldName: "p", pipelineConfig: { functions: ["f1"] } },
  ],
  functions: [{ functionId: "f1", name: "f", dataSourceName: "todos" }],
};

describe("deleting what is still used", () => {
  it.each([SCHEMA, UNREADABLE])(
    "refuses a data source, naming its users, with schema %j",
    async (sdl) => {
      const { service, inputOf } = setup({ ...USED, sdl });
      await expect(service.deleteDataSource("api", "todos")).rejects.toThrow(
        "Used by Query.a and function f.",
      );
      expect(inputOf("DeleteDataSourceCommand")).toBeUndefined();

      await service.deleteDataSource("api", "spare");
      expect(inputOf("DeleteDataSourceCommand")).toEqual({ apiId: "api", name: "spare" });
    },
  );

  it("refuses a function a pipeline runs", async () => {
    const { service, inputOf } = setup(USED);
    await expect(service.deleteFunction("api", "f1")).rejects.toThrow("Used by Query.p.");
    expect(inputOf("DeleteFunctionCommand")).toBeUndefined();

    await service.deleteFunction("api", "f2");
    expect(inputOf("DeleteFunctionCommand")).toEqual({ apiId: "api", functionId: "f2" });
  });
});

describe("saveResolver", () => {
  const form = {
    kind: RESOLVER_KINDS.unit,
    dataSourceName: "todos",
    functionIds: [],
    runtime: RUNTIMES.js,
    code: "x",
    request: "",
    response: "",
  };

  it("creates a resolver only on a field of the schema, nested types included", async () => {
    const { service, inputOf } = setup();
    await expect(
      service.saveResolver("api", { typeName: "Query", fieldName: "nope", form }),
    ).rejects.toThrow("Query.nope is not in the schema.");
    expect(inputOf("CreateResolverCommand")).toBeUndefined();

    await service.saveResolver("api", { typeName: "Todo", fieldName: "author", form });
    expect(inputOf("CreateResolverCommand")).toMatchObject({ typeName: "Todo" });
  });

  it("asks for a schema first, but lets Floci decide when the schema can't be read", async () => {
    const field = { typeName: "Query", fieldName: "nope", form };
    await expect(setup({ sdl: null }).service.saveResolver("api", field)).rejects.toThrow(
      QUERY_ALERTS.noSchema,
    );

    const { service, inputOf } = setup({ sdl: UNREADABLE });
    await service.saveResolver("api", field);
    expect(inputOf("CreateResolverCommand")).toBeDefined();
  });

  it("edits a resolver without reading the schema, but never changes its kind", async () => {
    const { service, sent } = setup();
    const field = { typeName: "Query", fieldName: "gone" };
    await service.saveResolver("api", { ...field, current: { kind: "UNIT" }, form });
    expect(sent.map(({ name }) => name)).toEqual(["UpdateResolverCommand"]);

    await expect(
      service.saveResolver("api", { ...field, current: { kind: "PIPELINE" }, form }),
    ).rejects.toThrow(RESOLVER_KIND_LOCKED);
  });
});

describe("switching to VTL", () => {
  const vtl = { runtime: RUNTIMES.vtl, code: "old", request: "REQ", response: "RES" };
  const cleared = { code: "", requestMappingTemplate: "REQ", responseMappingTemplate: "RES" };

  it("empties the JS code of a resolver, or Floci keeps running it", async () => {
    const { service, inputOf } = setup();
    const form = { kind: RESOLVER_KINDS.unit, dataSourceName: "todos", functionIds: [], ...vtl };
    const field = { typeName: "Query", fieldName: "a", form };
    await service.saveResolver("api", { ...field, current: { kind: "UNIT" } });
    expect(inputOf("UpdateResolverCommand")).toMatchObject(cleared);

    await service.saveResolver("api", field);
    expect(inputOf("CreateResolverCommand")).not.toHaveProperty("code");
  });

  it("empties the JS code of a function", async () => {
    const { service, inputOf } = setup();
    const form = { name: "f", dataSourceName: "todos", ...vtl };
    await service.saveFunction("api", { functionId: "f1", form });
    expect(inputOf("UpdateFunctionCommand")).toMatchObject(cleared);
  });
});

describe("saveDataSource", () => {
  const form = {
    name: "todos",
    type: DATA_SOURCE_TYPES.dynamodb,
    tableName: "new",
    functionArn: "",
    description: "",
  };
  const current: DataSource = {
    name: "todos",
    type: "AMAZON_DYNAMODB",
    dynamodbConfig: { tableName: "old", awsRegion: REGION, useCallerCredentials: true },
  };

  it("keeps the table settings IaC put on an edited data source", async () => {
    const { service, inputOf } = setup();
    await service.saveDataSource("api", { ...form, current });
    expect(inputOf("UpdateDataSourceCommand")?.dynamodbConfig).toEqual({
      tableName: "new",
      awsRegion: REGION,
      useCallerCredentials: true,
    });
  });

  it("sends an emptied description, which Floci keeps when it is left out", async () => {
    const { service, inputOf } = setup();
    await service.saveDataSource("api", { ...form, current: { ...current, description: "old" } });
    expect(inputOf("UpdateDataSourceCommand")?.description).toBe("");
  });

  it("creates without a current one and never changes the type", async () => {
    const { service, inputOf } = setup();
    await service.saveDataSource("api", form);
    expect(inputOf("CreateDataSourceCommand")).toMatchObject({ name: "todos" });

    await expect(
      service.saveDataSource("api", { ...form, current: { ...current, type: "NONE" } }),
    ).rejects.toThrow(DATA_SOURCE_TYPE_LOCKED);
  });
});
