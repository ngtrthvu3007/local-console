import { describe, expect, it, vi } from "vitest";
import { removePermissions } from "#services/lambda/operations/functions.ts";
import {
  apiGatewaySourcesOf,
  type ApiGatewayPermission,
} from "#services/apigateway/lambdaPermissions.ts";
import { ADD_TRIGGER_DEFAULTS } from "#services/lambda/schemas.ts";
import { DEFAULT_BATCH_SIZES } from "#services/lambda/constants.ts";
import { addTrigger, deleteTrigger, listTriggers } from "#services/lambda/operations/triggers.ts";
import {
  NO_INVOKE_PERMISSION,
  NO_ROUTE,
  apigatewayTriggerRows,
  s3Row,
  statesInvoking,
} from "#services/lambda/triggerRows.ts";
import { functionNameOfArn, mappingSourceOf } from "#services/lambda/helpers.ts";
import { DEFAULT_MAPPING_OPTIONS } from "#services/lambda/mappingOptions.ts";
import { triggerSchema } from "#services/lambda/schemas.ts";
import type { NotificationRule } from "#services/s3/notificationRules.ts";

const PREFIX = "ap-southeast-1:000000000000";

const permission = (
  apiId: string,
  stage: string,
  method: string,
  path: string,
): ApiGatewayPermission => ({ apiId, stage, method, path, statementIds: [] });
const allRoutesKnown = () => true;
const goneStatement = (apiId: string, stage: string, sid?: string) => ({
  Sid: sid,
  Principal: { Service: "apigateway.amazonaws.com" },
  Condition: {
    ArnLike: { "AWS:SourceArn": `arn:aws:execute-api:${PREFIX}:${apiId}/${stage}/GET/gone` },
  },
});

describe("mappingSourceOf", () => {
  it("reads the source and resource from the event source ARN", () => {
    expect(mappingSourceOf(`arn:aws:sqs:${PREFIX}:orders`)).toEqual({
      source: "sqs",
      resource: "orders",
    });
    expect(
      mappingSourceOf(`arn:aws:dynamodb:${PREFIX}:table/orders/stream/2026-11-19T00:00:00.000`),
    ).toEqual({ source: "dynamodb", resource: "orders" });
    expect(mappingSourceOf(`arn:aws:kinesis:${PREFIX}:stream/clicks`)).toEqual({
      source: "kinesis",
      resource: "clicks",
    });
  });
});

describe("functionNameOfArn", () => {
  it("drops the version or alias", () => {
    expect(functionNameOfArn(`arn:aws:lambda:${PREFIX}:function:resize`)).toBe("resize");
    expect(functionNameOfArn(`arn:aws:lambda:${PREFIX}:function:resize:prod`)).toBe("resize");
  });
});

describe("apigatewayTriggerRows", () => {
  const sources = [
    permission("a1", "*", "GET", "/items/*"),
    permission("k9", "*", "*", "/*"),
    permission("gone", "*", "POST", "/x"),
  ];
  const apis = [
    { id: "a1", name: "orders-rest", version: "v1", type: "REST" },
    { id: "k9", name: "orders-http", version: "v2", type: "HTTP" },
  ] as const;

  it("links each source to its API page by version", () => {
    expect(apigatewayTriggerRows(sources, [], [...apis], allRoutesKnown).slice(0, 2)).toEqual([
      {
        id: "apigateway:a1:GET:/items/*",
        source: "apigateway",
        resource: "orders-rest",
        details: "GET /items/*",
        href: "/apigateway/v1/a1",
        warning: NO_ROUTE,
      },
      {
        id: "apigateway:k9:*:/*",
        source: "apigateway",
        resource: "orders-http",
        details: "* /*",
        href: "/apigateway/v2/k9",
      },
    ]);
  });

  it("shows a deleted API as its ID without a link", () => {
    const [deleted] = apigatewayTriggerRows([sources[2]], [], [...apis], allRoutesKnown);

    expect(deleted).toMatchObject({ resource: "gone", details: "POST /x" });
    expect(deleted.href).toBeUndefined();
  });

  it("names the authorizer instead of a method for an authorizer permission", () => {
    const [row] = apigatewayTriggerRows(
      [permission("a1", "authorizers", "au7", "")],
      [],
      [...apis],
      allRoutesKnown,
    );

    expect(row).toMatchObject({ resource: "orders-rest", details: "Authorizer au7" });
  });

  it("shows a permission without a source ARN as any API", () => {
    expect(
      apigatewayTriggerRows([permission("*", "*", "*", "")], [], [...apis], allRoutesKnown),
    ).toEqual([
      {
        id: "apigateway:*:*:",
        source: "apigateway",
        resource: "Any API",
        details: "Permission has no source ARN",
        href: undefined,
      },
    ]);
  });
});

describe("apigatewayTriggerRows with integrations", () => {
  const apis = [{ id: "k9", name: "orders-http", version: "v2", type: "HTTP" }] as const;
  const defaultRoute = { apiId: "k9", stage: "*", method: "$default", path: "" };
  const getItem = { apiId: "k9", stage: "*", method: "GET", path: "/items/{id}" };

  it("merges an integration with the permission that covers it", () => {
    const rows = apigatewayTriggerRows(
      [permission("k9", "*", "*", "/items/*")],
      [getItem],
      [...apis],
      allRoutesKnown,
    );

    expect(rows).toEqual([
      expect.objectContaining({ details: "GET /items/{id}", warning: undefined }),
    ]);
  });

  it("warns about an integration no permission covers and keeps unrelated permissions", () => {
    const rows = apigatewayTriggerRows(
      [permission("k9", "*", "POST", "/orders")],
      [defaultRoute],
      [...apis],
      allRoutesKnown,
    );

    expect(rows).toEqual([
      expect.objectContaining({ details: "$default", warning: NO_INVOKE_PERMISSION }),
      expect.objectContaining({ details: "POST /orders", warning: NO_ROUTE }),
    ]);
  });

  it("lets a permission without a source ARN cover every integration", () => {
    const rows = apigatewayTriggerRows(
      [permission("*", "*", "*", "")],
      [defaultRoute, getItem],
      [...apis],
      allRoutesKnown,
    );

    expect(rows.map((row) => [row.details, row.warning])).toEqual([
      ["$default", undefined],
      ["GET /items/{id}", undefined],
    ]);
  });
});

describe("apigatewayTriggerRows without a route", () => {
  const apis = [{ id: "k9", name: "orders-http", version: "v2", type: "HTTP" }] as const;
  const gone = { ...permission("k9", "*", "GET", "/gone"), statementIds: ["s1"] };
  const rowOf = (source: typeof gone) =>
    apigatewayTriggerRows([source], [], [...apis], allRoutesKnown)[0];
  const sourcesOfStatements = (...statements: object[]) =>
    apiGatewaySourcesOf(JSON.stringify({ Statement: statements }));

  it("marks a permission no integration covers, keeping the API link", () => {
    expect(rowOf(gone)).toMatchObject({
      details: "GET /gone",
      warning: NO_ROUTE,
      statementIds: ["s1"],
      href: "/apigateway/v2/k9",
    });
  });

  it("marks a permission of a deleted API, without a link", () => {
    const row = rowOf({ ...gone, apiId: "gone" });

    expect(row.warning).toBe(NO_ROUTE);
    expect(row.href).toBeUndefined();
  });

  it("keeps every statement of merged permissions", () => {
    const sources = sourcesOfStatements(
      goneStatement("k9", "*", "a"),
      goneStatement("k9", "test-invoke-stage", "b"),
    );

    expect(sources).toEqual([expect.objectContaining({ statementIds: ["a", "b"] })]);
  });

  it("does not mark a method permission on the path of an ANY route", () => {
    const rows = apigatewayTriggerRows(
      [gone],
      [{ apiId: "k9", stage: "*", method: "ANY", path: "/gone" }],
      [...apis],
      allRoutesKnown,
    );

    expect(rows.map((row) => [row.details, row.warning, row.statementIds])).toEqual([
      ["ANY /gone", NO_INVOKE_PERMISSION, undefined],
      ["GET /gone", undefined, undefined],
    ]);
  });

  const apiWide = { ...permission("k9", "*", "*", ""), statementIds: ["wide"] };

  it("does not mark an API-wide permission of a listed API, which may serve its authorizer", () => {
    const row = rowOf(apiWide);

    expect(row.warning).toBeUndefined();
    expect(row.statementIds).toBeUndefined();
  });

  it("marks an API-wide permission of a deleted API", () => {
    expect(rowOf({ ...apiWide, apiId: "gone" })).toMatchObject({
      warning: NO_ROUTE,
      statementIds: ["wide"],
    });
  });

  it("does not mark authorizer or Any API permissions", () => {
    const rows = apigatewayTriggerRows(
      [
        { ...permission("k9", "authorizers", "au7", ""), statementIds: ["auth"] },
        { ...permission("*", "*", "*", ""), statementIds: ["any"] },
      ],
      [],
      [...apis],
      allRoutesKnown,
    );

    expect(rows.map((row) => [row.warning, row.statementIds])).toEqual([
      [undefined, undefined],
      [undefined, undefined],
    ]);
  });

  it("leaves statementIds unset when no statement has a Sid", () => {
    const [source] = sourcesOfStatements(goneStatement("k9", "*"));
    const row = rowOf(source);

    expect(row.warning).toBe(NO_ROUTE);
    expect(row.statementIds).toBeUndefined();
  });
});

describe("apigatewayTriggerRows with a wildcard inside the permission path", () => {
  const apis = [{ id: "k9", name: "orders-http", version: "v2", type: "HTTP" }] as const;
  const rowsOf = (permissionPath: string, routePath: string) =>
    apigatewayTriggerRows(
      [permission("k9", "*", "GET", permissionPath)],
      [{ apiId: "k9", stage: "*", method: "GET", path: routePath }],
      [...apis],
      allRoutesKnown,
    ).map((row) => [row.details, row.warning]);

  it("covers the route whose path parameter it replaces with *", () => {
    expect(rowsOf("/users/*/orders", "/users/{id}/orders")).toEqual([
      ["GET /users/{id}/orders", undefined],
    ]);
  });

  it("does not cover a route that ends differently", () => {
    expect(rowsOf("/users/*/orders", "/users/{id}/items")).toEqual([
      ["GET /users/{id}/items", NO_INVOKE_PERMISSION],
      ["GET /users/*/orders", NO_ROUTE],
    ]);
  });

  it.each([
    ["/users/*/orders", "/users/1/history/orders", true],
    ["/a/*/b/*/c", "/a/1/b/2/c", true],
    ["/a/*/b/*/c", "/a/1/x/2/c", false],
    ["/a/*/a", "/a/a", false],
    ["/*", "/a/b", true],
    ["", "/a/b", true],
  ])("matches %j against %j: %s", (permissionPath, routePath, isCovered) => {
    expect(rowsOf(permissionPath, routePath)).toHaveLength(isCovered ? 1 : 2);
  });
});

describe("listTriggers API Gateway permissions when listing routes fails", () => {
  const fn = { name: "fn", arn: `arn:aws:lambda:${PREFIX}:function:fn` };
  const listed = { id: "k9", name: "orders-http", version: "v2", type: "HTTP" };
  const other = { id: "a1", name: "orders-rest", version: "v1", type: "REST" };
  const policy = JSON.stringify({
    Statement: [goneStatement("k9", "*", "s9"), goneStatement("a1", "*", "s1")],
  });
  const none = async () => [];
  const listRejected = () => Promise.reject(new Error("unavailable"));
  const markedRows = async (apigateway: object) => {
    const services = {
      lambda: { listMappings: none, getPolicy: async () => policy },
      s3: { listBuckets: none },
      sns: { listSubscriptionsOfEndpoint: none },
      eventbridge: { listEventSources: async () => ({ rules: [], schedules: [] }) },
      cognito: { listPoolTriggers: none },
      secrets: { listRotatedSecrets: none },
      stepfunctions: { listStateMachines: none },
      apigateway: { listRoutes: none, listResources: none, ...apigateway },
    } as unknown as Parameters<typeof listTriggers>[0];
    const rows = await listTriggers(services, fn);

    return rows.map((row) => [row.id.split(":")[1], row.warning, row.statementIds]);
  };

  it("marks permissions when every route was listed", async () => {
    const listApis = async () => ({ rows: [listed, other], failures: [] });

    expect(await markedRows({ listApis })).toEqual([
      ["k9", NO_ROUTE, ["s9"]],
      ["a1", NO_ROUTE, ["s1"]],
    ]);
  });

  it("marks nothing when the APIs could not be listed", async () => {
    expect(await markedRows({ listApis: listRejected })).toEqual([
      ["k9", undefined, undefined],
      ["a1", undefined, undefined],
    ]);
  });

  it("does not mark the API whose routes could not be listed", async () => {
    const listApis = async () => ({ rows: [listed, other], failures: [] });

    expect(await markedRows({ listApis, listRoutes: listRejected })).toEqual([
      ["k9", undefined, undefined],
      ["a1", NO_ROUTE, ["s1"]],
    ]);
  });

  it("does not mark an API with a stage-variable integration", async () => {
    const listApis = async () => ({ rows: [listed, other], failures: [] });
    const listRoutes = async () => [
      { key: "GET /items", integrationUri: "${stageVariables.fn}" },
    ];

    expect(await markedRows({ listApis, listRoutes })).toEqual([
      ["k9", undefined, undefined],
      ["a1", NO_ROUTE, ["s1"]],
    ]);
  });

  it("does not mark an API missing from a partial listing", async () => {
    const listApis = async () => ({
      rows: [listed],
      failures: [{ family: "REST", error: new Error("unavailable") }],
    });

    expect(await markedRows({ listApis })).toEqual([
      ["k9", NO_ROUTE, ["s9"]],
      ["a1", undefined, undefined],
    ]);
  });
});

describe("removePermissions", () => {
  it("ignores a statement already gone", async () => {
    const send = vi
      .fn()
      .mockRejectedValueOnce({ name: "ResourceNotFoundException" })
      .mockResolvedValue({});
    const lambda = { send } as unknown as Parameters<typeof removePermissions>[0];

    await expect(removePermissions(lambda, "fn", ["a", "b"])).resolves.toBeUndefined();

    expect(send.mock.calls.map(([command]) => command.input.StatementId)).toEqual(["a", "b"]);
  });
});

describe("deleteTrigger", () => {
  it("removes every statement of an API Gateway row", async () => {
    const removePermissions = vi.fn().mockResolvedValue(undefined);
    const services = { lambda: { removePermissions } } as unknown as Parameters<
      typeof deleteTrigger
    >[0];
    const row = {
      id: "apigateway:k9:GET:/gone",
      source: "apigateway" as const,
      resource: "orders-http",
      details: "GET /gone",
      statementIds: ["a", "b"],
    };

    await deleteTrigger(services, row, "fn");

    expect(removePermissions).toHaveBeenCalledWith("fn", ["a", "b"]);
  });
});

describe("s3Row", () => {
  const rule: NotificationRule = {
    id: "on-upload",
    destination: "lambda",
    arn: `arn:aws:lambda:${PREFIX}:function:resize`,
    events: ["s3:ObjectCreated:*"],
  };

  it("builds the id from the rule's id, keeping the bucket second", () => {
    const { id } = s3Row("uploads", rule, 3);
    expect(id).toBe("s3:uploads:on-upload");
    expect(id.split(":")[1]).toBe("uploads");
  });

  it("falls back to the position for a rule without an id", () => {
    expect(s3Row("uploads", { ...rule, id: "" }, 3).id).toBe("s3:uploads:3");
  });
});

describe("statesInvoking", () => {
  const arn = `arn:aws:lambda:${PREFIX}:function:report`;
  const task = (resource: string, parameters?: object) => ({
    Type: "Task",
    Resource: resource,
    ...(parameters ? { Parameters: parameters } : {}),
    End: true,
  });

  it("finds Task states calling the function by name, ARN, alias or direct resource, in branches too", () => {
    const definition = JSON.stringify({
      StartAt: "A",
      States: {
        A: task("arn:aws:states:::lambda:invoke", { FunctionName: "report" }),
        B: task("arn:aws:states:::lambda:invoke.waitForTaskToken", { FunctionName: `${arn}:prod` }),
        C: task(arn),
        D: task("arn:aws:states:::lambda:invoke", { FunctionName: "other" }),
        E: {
          Type: "Parallel",
          Branches: [
            {
              StartAt: "F",
              States: { F: task("arn:aws:states:::lambda:invoke", { FunctionName: arn }) },
            },
          ],
        },
      },
    });

    expect(statesInvoking(definition, "report", arn)).toEqual(["A", "B", "C", "F"]);
  });

  it("ignores dynamic function names and invalid definitions", () => {
    const dynamic = JSON.stringify({
      States: { A: task("arn:aws:states:::lambda:invoke", { "FunctionName.$": "$.fn" }) },
    });

    expect(statesInvoking(dynamic, "report", arn)).toEqual([]);
    expect(statesInvoking("not json", "report", arn)).toEqual([]);
  });
});

describe("triggerSchema for Kinesis", () => {
  const kinesisTrigger = {
    source: "kinesis" as const,
    bucket: "",
    events: [],
    prefix: "",
    suffix: "",
    queueArn: "",
    table: "",
    stream: `arn:aws:kinesis:${PREFIX}:stream/orders`,
    startingPosition: "LATEST" as const,
    batchSize: "100",
    enabled: true,
    ...DEFAULT_MAPPING_OPTIONS,
  };
  const issuePaths = (values: object) =>
    triggerSchema.safeParse(values).error?.issues.map((issue) => issue.path.join(".")) ?? [];

  it("accepts a stream with a batch size in range", () => {
    expect(issuePaths(kinesisTrigger)).toEqual([]);
    expect(issuePaths({ ...kinesisTrigger, batchSize: "10000" })).toEqual([]);
  });

  it("asks for a data stream", () => {
    expect(issuePaths({ ...kinesisTrigger, stream: "" })).toEqual(["stream"]);
  });

  it("rejects a batch size outside 1–10000", () => {
    expect(issuePaths({ ...kinesisTrigger, batchSize: "0" })).toEqual(["batchSize"]);
    expect(issuePaths({ ...kinesisTrigger, batchSize: "10001" })).toEqual(["batchSize"]);
  });
});

describe("addTrigger for a DynamoDB table", () => {
  const STREAM_ARN = "arn:aws:dynamodb:us-east-1:000000000000:table/orders/stream/1";
  const values = triggerSchema.parse({
    ...ADD_TRIGGER_DEFAULTS,
    source: "dynamodb",
    table: "orders",
    batchSize: String(DEFAULT_BATCH_SIZES.dynamodb),
  });
  const servicesWith = (table: object) => {
    const createStreamTrigger = vi.fn().mockResolvedValue({ UUID: "new" });
    const services = {
      lambda: { createStreamTrigger },
      s3: {},
      dynamodb: { getTable: vi.fn().mockResolvedValue(table) },
    } as unknown as Parameters<typeof addTrigger>[0];
    return { services, createStreamTrigger };
  };
  const fn = { name: "fn", arn: "arn:aws:lambda:us-east-1:000000000000:function:fn" };

  it("refuses a table whose stream is off", async () => {
    const { services, createStreamTrigger } = servicesWith({ TableName: "orders" });
    await expect(addTrigger(services, fn, values)).rejects.toThrow("orders: Stream is off.");
    expect(createStreamTrigger).not.toHaveBeenCalled();
  });

  it("triggers on the table's latest stream", async () => {
    const { services, createStreamTrigger } = servicesWith({
      LatestStreamArn: STREAM_ARN,
      StreamSpecification: { StreamEnabled: true },
    });
    await addTrigger(services, fn, values);
    expect(createStreamTrigger).toHaveBeenCalledWith(
      expect.objectContaining({ functionName: "fn", streamArn: STREAM_ARN, batchSize: 100 }),
    );
  });
});
