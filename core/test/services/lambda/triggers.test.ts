import { describe, expect, it, vi } from "vitest";
import { ADD_TRIGGER_DEFAULTS } from "#services/lambda/schemas.ts";
import { DEFAULT_BATCH_SIZES } from "#services/lambda/constants.ts";
import { addTrigger } from "#services/lambda/operations/triggers.ts";
import {
  NO_INVOKE_PERMISSION,
  apigatewayTriggerRows,
  s3Row,
  statesInvoking,
} from "#services/lambda/triggerRows.ts";
import { functionNameOfArn, mappingSourceOf } from "#services/lambda/helpers.ts";
import { DEFAULT_MAPPING_OPTIONS } from "#services/lambda/mappingOptions.ts";
import { triggerSchema } from "#services/lambda/schemas.ts";
import type { NotificationRule } from "#services/s3/notificationRules.ts";

const PREFIX = "ap-southeast-1:000000000000";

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
    { apiId: "a1", stage: "*", method: "GET", path: "/items/*" },
    { apiId: "k9", stage: "*", method: "*", path: "/*" },
    { apiId: "gone", stage: "*", method: "POST", path: "/x" },
  ];
  const apis = [
    { id: "a1", name: "orders-rest", version: "v1", type: "REST" },
    { id: "k9", name: "orders-http", version: "v2", type: "HTTP" },
  ] as const;

  it("links each source to its API page by version", () => {
    expect(apigatewayTriggerRows(sources, [], [...apis]).slice(0, 2)).toEqual([
      {
        id: "apigateway:a1:GET:/items/*",
        source: "apigateway",
        resource: "orders-rest",
        details: "GET /items/*",
        href: "/apigateway/v1/a1",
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
    const [deleted] = apigatewayTriggerRows([sources[2]], [], [...apis]);

    expect(deleted).toMatchObject({ resource: "gone", details: "POST /x" });
    expect(deleted.href).toBeUndefined();
  });

  it("names the authorizer instead of a method for an authorizer permission", () => {
    const [row] = apigatewayTriggerRows(
      [{ apiId: "a1", stage: "authorizers", method: "au7", path: "" }],
      [],
      [...apis],
    );

    expect(row).toMatchObject({ resource: "orders-rest", details: "Authorizer au7" });
  });

  it("shows a permission without a source ARN as any API", () => {
    expect(
      apigatewayTriggerRows([{ apiId: "*", stage: "*", method: "*", path: "" }], [], [...apis]),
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
      [{ apiId: "k9", stage: "*", method: "*", path: "/items/*" }],
      [getItem],
      [...apis],
    );

    expect(rows).toEqual([
      expect.objectContaining({ details: "GET /items/{id}", warning: undefined }),
    ]);
  });

  it("warns about an integration no permission covers and keeps unrelated permissions", () => {
    const rows = apigatewayTriggerRows(
      [{ apiId: "k9", stage: "*", method: "POST", path: "/orders" }],
      [defaultRoute],
      [...apis],
    );

    expect(rows).toEqual([
      expect.objectContaining({ details: "$default", warning: NO_INVOKE_PERMISSION }),
      expect.objectContaining({ details: "POST /orders" }),
    ]);
  });

  it("lets a permission without a source ARN cover every integration", () => {
    const rows = apigatewayTriggerRows(
      [{ apiId: "*", stage: "*", method: "*", path: "" }],
      [defaultRoute, getItem],
      [...apis],
    );

    expect(rows.map((row) => [row.details, row.warning])).toEqual([
      ["$default", undefined],
      ["GET /items/{id}", undefined],
    ]);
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
