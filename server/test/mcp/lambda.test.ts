import { describe, expect, it } from "vitest";
import { z } from "zod";
import { DEFAULT_BATCH_SIZES } from "@localconsole/core/lambda";
import { MCP_MAX_TEXT_CHARS } from "../../src/mcp/constants.ts";
import {
  LAMBDA_TOOLS,
  NOT_DELETABLE_MESSAGE,
  TRIGGER_NOT_FOUND,
} from "../../src/mcp/tools/lambda.ts";
import { toolKit } from "./toolKit.ts";

const { tool, namesWith, messagesOf, run: kitRun } = toolKit(LAMBDA_TOOLS);

const parse = (name: string, input: unknown) => tool(name).inputSchema.safeParse(input);

const run = (name: string, input: unknown, lambdaFake: object) =>
  kitRun(name, input, { lambda: lambdaFake, region: "us-east-1" });

describe("Lambda tools", () => {
  it("names the function resource function", () => {
    for (const name of LAMBDA_TOOLS.tools.map((item) => item.name))
      expect(
        Object.keys((z.toJSONSchema(tool(name).inputSchema, { io: "input" }) as any).properties),
        name,
      ).not.toEqual(expect.arrayContaining(["functionName"]));
  });

  it("warns that environment values enter the context", () => {
    for (const name of ["lambda_read_function", "lambda_update_function"])
      expect(tool(name).description, name).toContain("enter your context");
  });

  it("has the 9 tools of the spec", () => {
    expect(LAMBDA_TOOLS.tools.map((item) => item.name)).toEqual([
      "lambda_read_function",
      "lambda_create_function",
      "lambda_update_function",
      "lambda_deploy_code",
      "lambda_invoke_function",
      "lambda_add_trigger",
      "lambda_update_trigger",
      "lambda_delete_trigger",
      "lambda_delete_function",
    ]);
  });

  it("marks read and destructive tools", () => {
    expect(namesWith("readOnlyHint")).toEqual(["lambda_read_function"]);
    expect(namesWith("destructiveHint")).toEqual([
      "lambda_update_function",
      "lambda_deploy_code",
      "lambda_delete_trigger",
      "lambda_delete_function",
    ]);
  });

  it("needs a name for every read method except list", () => {
    expect(messagesOf("lambda_read_function", { method: "get" })).toEqual([
      'Enter function for method "get".',
    ]);
    expect(parse("lambda_read_function", { method: "list" }).success).toBe(true);
  });

  it("needs something to change on lambda_update_function", () => {
    expect(messagesOf("lambda_update_function", { function: "f" })).toEqual([
      "Send general, environment, kmsKeyArn or asyncInvocation.",
    ]);
    expect(
      parse("lambda_update_function", { function: "f", general: { memory: 256 } }).success,
    ).toBe(true);
    expect(parse("lambda_update_function", { function: "f", asyncInvocation: null }).success).toBe(
      true,
    );
  });

  it("takes environment variables as an object and checks them like the form", () => {
    const created = parse("lambda_create_function", { function: "f", environment: { A: "1" } });
    expect(created.data).toMatchObject({ environment: [{ key: "A", value: "1" }], memory: 128 });
    expect(
      messagesOf("lambda_create_function", { function: "f", environment: { AWS_REGION: "x" } }),
    ).toEqual(["Reserved by Lambda."]);
  });

  it("takes payload or template on lambda_invoke_function, not both", () => {
    expect(
      messagesOf("lambda_invoke_function", {
        function: "f",
        payload: "{}",
        template: "Hello world",
      }),
    ).toEqual(["Send payload or template, not both."]);
    expect(parse("lambda_invoke_function", { function: "f", template: "Nope" }).success).toBe(
      false,
    );
    expect(parse("lambda_invoke_function", { function: "f", template: "S3 Put" }).success).toBe(
      true,
    );
    expect(parse("lambda_invoke_function", { function: "f", payload: "{oops" }).success).toBe(
      false,
    );
  });

  it("only edits queue and stream triggers", () => {
    expect(
      messagesOf("lambda_update_trigger", { function: "f", id: "s3:b:0", batchSize: 5 }),
    ).toEqual(["Only queue and stream triggers can be edited."]);
    expect(
      parse("lambda_update_trigger", { function: "f", id: "mapping:u", batchSize: 5 }).success,
    ).toBe(true);
  });

  it("accepts numbers for number fields", () => {
    const schema = z.toJSONSchema(tool("lambda_add_trigger").inputSchema, { io: "input" }) as any;
    for (const field of ["batchSize", "retryAttempts", "maxRecordAge"])
      expect(schema.properties[field].type, field).toEqual(
        expect.arrayContaining(["string", "number"]),
      );
    expect(schema.properties.filterPatterns.items.properties.pattern.description).toContain(
      '{"body":',
    );
    expect(schema.properties.onFailureArn.description).toBeTruthy();
  });

  it("leaves batchSize to the handler so it follows the source", () => {
    expect(
      parse("lambda_add_trigger", { function: "f", source: "dynamodb", table: "t" }).data,
    ).not.toHaveProperty("batchSize");
  });

  it("states the batchSize defaults of the source", () => {
    expect(tool("lambda_add_trigger").description).toContain(
      `defaults to ${DEFAULT_BATCH_SIZES.sqs} (sqs) and ${DEFAULT_BATCH_SIZES.kinesis} (streams)`,
    );
  });
});

describe("trigger ids", () => {
  const UUID = "0a1b2c3d-1111-2222-3333-444455556666";

  it("reads a bare UUID as mapping:<UUID> on update and delete", () => {
    expect(
      parse("lambda_update_trigger", { function: "f", id: UUID, batchSize: 5 }).data,
    ).toMatchObject({ id: `mapping:${UUID}` });
    expect(parse("lambda_delete_trigger", { function: "f", id: UUID }).data).toMatchObject({
      id: `mapping:${UUID}`,
    });
  });

  it("deletes a mapping given as a bare UUID", async () => {
    const deleted: string[] = [];
    const result = await run(
      "lambda_delete_trigger",
      { function: "f", id: UUID },
      {
        listMappings: async () => [{ UUID }],
        deleteMapping: async (uuid: string) => {
          deleted.push(uuid);
        },
      },
    );
    expect(result.structuredContent).toMatchObject({ deleted: `mapping:${UUID}` });
    expect(deleted).toEqual([UUID]);
  });
});

describe("lambda_delete_trigger with a row id", () => {
  const deleteRow = async (row: { id: string; source: string; statementIds?: string[] }) => {
    const deleted: unknown[] = [];
    const result = await kitRun(
      "lambda_delete_trigger",
      { function: "f", id: row.id },
      {
        region: "us-east-1",
        lambda: {
          getFunction: async () => ({
            Configuration: { FunctionName: "f", FunctionArn: "arn:f" },
          }),
        },
        lambdaTriggers: {
          listTriggers: async () => [row],
          deleteTrigger: async (...args: unknown[]) => void deleted.push(args),
        },
      },
    );
    return { result, deleted };
  };

  it.each([
    { id: "sns:arn:sub", source: "sns" },
    { id: "apigateway:k9:GET:/gone", source: "apigateway", statementIds: ["s1"] },
  ])("passes the $source row and the function name to deleteTrigger", async (row) => {
    const { result, deleted } = await deleteRow(row);
    expect(result.isError).toBeFalsy();
    expect(deleted).toEqual([[row, "f"]]);
  });

  it.each([
    { id: "apigateway:k9:GET:/x", source: "apigateway" },
    { id: "eventbridge:default/rule", source: "eventbridge" },
  ])("refuses the $source row that is still in use", async (row) => {
    const { result, deleted } = await deleteRow(row);
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(NOT_DELETABLE_MESSAGE);
    expect(deleted).toEqual([]);
  });
});

describe("lambda_add_trigger source", () => {
  const ARN = "arn:aws:sqs:us-east-1:000000000000:orders";
  const STREAM_ARN = "arn:aws:kinesis:us-east-1:000000000000:stream/clicks";

  const addWith = async (input: object) => {
    const added: unknown[] = [];
    const result = await kitRun(
      "lambda_add_trigger",
      { function: "f", ...input },
      {
        lambda: {
          getFunction: async () => ({ Configuration: { FunctionName: "f", FunctionArn: "arn:f" } }),
        },
        sqs: {
          getQueue: async (name: string) => ({ arn: `arn:aws:sqs:us-east-1:000000000000:${name}` }),
        },
        kinesis: { getStream: async () => ({ StreamName: "clicks", StreamARN: STREAM_ARN }) },
        sns: {
          getTopic: async (name: string) => {
            if (name === "nope") throw Object.assign(new Error("x"), { name: "NotFoundException" });
            return { arn: `arn:aws:sns:us-east-1:000000000000:${name}` };
          },
        },
        lambdaTriggers: {
          addTrigger: async (_fn: unknown, values: unknown) => {
            added.push(values);
            return { UUID: "u" };
          },
        },
      },
    );
    return { added, text: result.content[0].text };
  };

  it("turns a queue name into its ARN and keeps an ARN", async () => {
    for (const queue of ["orders", ARN])
      expect((await addWith({ queue })).added).toMatchObject([{ source: "sqs", queueArn: ARN }]);
  });

  it("tells the source from the field that is sent", async () => {
    expect((await addWith({ bucket: "b" })).added).toMatchObject([{ source: "s3", bucket: "b" }]);
    expect((await addWith({ table: "t" })).added).toMatchObject([
      { source: "dynamodb", table: "t", batchSize: String(DEFAULT_BATCH_SIZES.dynamodb) },
    ]);
    for (const stream of ["clicks", STREAM_ARN])
      expect((await addWith({ stream })).added).toMatchObject([
        { source: "kinesis", stream: STREAM_ARN },
      ]);
    expect((await addWith({ source: "sqs", queue: "orders" })).added).toHaveLength(1);
  });

  it("tells the kind of a failure destination from its ARN", async () => {
    const onFailureArn = "arn:aws:sns:us-east-1:000000000000:alerts";
    expect((await addWith({ stream: "clicks", onFailureArn })).added).toMatchObject([
      { onFailureKind: "sns", onFailureArn },
    ]);
  });

  it.each([
    ["sqs", { queue: "orders", onFailureArn: "arn:aws:sns:x" }, "onFailureArn"],
    ["sqs", { queue: "orders", retryAttempts: 2 }, "retryAttempts"],
    ["sqs", { queue: "orders", prefix: "in/" }, "prefix"],
    ["s3", { bucket: "b", filterPatterns: [{ pattern: "{}" }] }, "filterPatterns"],
    ["s3", { bucket: "b", batchSize: 5 }, "batchSize"],
    ["kinesis", { stream: "clicks", suffix: ".json" }, "suffix"],
  ])("refuses an option a trigger on %s would drop: %j", async (source, input, field) => {
    const { added, text } = await addWith(input);

    expect(added).toEqual([]);
    expect(text).toContain(`${field} has no effect on a trigger of source ${source}`);
  });

  it.each([
    ["no source", {}],
    ["two sources", { queue: "orders", table: "t" }],
    ["another source", { source: "s3", queue: "orders" }],
  ])("refuses %s instead of guessing", async (_case, input) => {
    const { added, text } = await addWith(input);

    expect(added).toEqual([]);
    expect(text).toBe(
      "Send exactly one of bucket, queue, table and stream; source, when sent, must match it.",
    );
  });
});

describe("lambda_update_trigger", () => {
  it("refuses a stream option on a queue trigger", async () => {
    const result = await run(
      "lambda_update_trigger",
      { function: "f", id: "mapping:mine", maxRecordAge: 60 },
      {
        listMappings: async () => [
          { UUID: "mine", EventSourceArn: "arn:aws:sqs:us-east-1:000000000000:orders" },
        ],
      },
    );
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("maxRecordAge has no effect");
  });
});

describe("lambda_delete_trigger with a mapping id", () => {
  it("refuses a mapping that isn't the function's", async () => {
    const deleted: string[] = [];
    const result = await run(
      "lambda_delete_trigger",
      { function: "f", id: "mapping:other" },
      {
        listMappings: async () => [{ UUID: "mine" }],
        deleteMapping: async (uuid: string) => {
          deleted.push(uuid);
        },
      },
    );
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(TRIGGER_NOT_FOUND("mapping:other"));
    expect(deleted).toEqual([]);
  });
});

describe("lambda_invoke_function", () => {
  const invokeWith = (response: string) =>
    run(
      "lambda_invoke_function",
      { function: "f" },
      { invoke: async () => ({ status: "succeeded", durationMs: 1, response, logs: "" }) },
    );

  it.each([
    ["an object", { a: 1 }],
    ["JSON text", '{"a":1}'],
  ])("takes the payload as %s", async (_form, payload) => {
    const invoked: { payload: string }[] = [];
    await run(
      "lambda_invoke_function",
      { function: "f", payload },
      { invoke: async (input: { payload: string }) => void invoked.push(input) },
    );
    expect(invoked).toMatchObject([{ payload: '{"a":1}' }]);
    expect(messagesOf("lambda_invoke_function", { function: "f", payload: "{" })).toHaveLength(1);
  });

  it("cuts a long response", async () => {
    const body = JSON.stringify({
      statusCode: 200,
      body: JSON.stringify("x".repeat(MCP_MAX_TEXT_CHARS)),
    });
    const { structuredContent } = await invokeWith(body);
    expect(structuredContent).toMatchObject({ truncated: true });
    expect(structuredContent?.response).toHaveLength(MCP_MAX_TEXT_CHARS);
  });

  it("returns a JSON response once, as data, and other text as it is", async () => {
    const response = { statusCode: 200, body: '{"id":1}' };

    expect((await invokeWith(JSON.stringify(response))).structuredContent).toEqual({
      status: "succeeded",
      durationMs: 1,
      response,
      logs: "",
      consoleUrl: "/lambda/functions/f?tab=test",
    });
    expect((await invokeWith('"hello"')).structuredContent?.response).toBe('"hello"');
  });
});

describe("lambda_delete_function", () => {
  it("deletes the functions that exist and lists the others", async () => {
    const deleted: unknown[] = [];
    const result = await kitRun(
      "lambda_delete_function",
      { functions: ["nope", "sync"] },
      {
        lambda: {
          getFunction: async (name: string) => {
            if (name === "nope")
              throw Object.assign(new Error("x"), { name: "ResourceNotFoundException" });
            return { Configuration: { FunctionName: name, FunctionArn: `arn:${name}` } };
          },
          listRotationUses: async () => [],
          deleteFunctions: async ({ functions }: { functions: { name: string }[] }) => {
            deleted.push(...functions.map(({ name }) => name));
            return { count: functions.length, failures: [] };
          },
        },
        cognito: { listTriggerUses: async () => [] },
      },
    );

    expect(deleted).toEqual(["sync"]);
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      count: 1,
      failures: ["nope: Function nope not found."],
    });
  });
});

describe("asyncInvocation destinations", () => {
  const FN_ARN = "arn:aws:lambda:us-east-1:000000000000:function:fn";
  const QUEUE_ARN = "arn:aws:sqs:us-east-1:000000000000:failed";
  const BUCKET_ARN = "arn:aws:s3:::failed-events";
  const update = async (asyncInvocation: object, current: object | null = null, more = {}) => {
    const saved: object[] = [];
    const result = await kitRun(
      "lambda_update_function",
      { function: "fn", asyncInvocation, ...more },
      {
        lambda: {
          getFunction: async () => ({ Configuration: { FunctionName: "fn", FunctionArn: FN_ARN } }),
          getAsyncInvocation: async () => current,
          updateConfiguration: async (_name: string, values: object) => void saved.push(values),
          putAsyncInvocation: async (_name: string, values: object) => void saved.push(values),
        },
        sqs: {
          getQueue: async (name: string) => {
            if (name !== "failed")
              throw Object.assign(new Error(name), { name: "QueueDoesNotExist" });
            return { arn: QUEUE_ARN };
          },
        },
      },
    );
    return { result, saved };
  };

  it("tells the kind from the ARN", async () => {
    const { result, saved } = await update({ onFailureArn: QUEUE_ARN });
    expect(result.isError, result.content[0].text).toBeFalsy();
    expect(saved).toMatchObject([{ onFailureKind: "sqs", onFailureArn: QUEUE_ARN }]);
  });

  it("drops a destination the form can't show only when asked to", async () => {
    const current = { DestinationConfig: { OnFailure: { Destination: BUCKET_ARN } } };

    expect((await update({ retryAttempts: 1 }, current)).saved).toMatchObject([
      { onFailureArn: BUCKET_ARN },
    ]);
    expect((await update({ onFailureKind: "none" }, current)).saved).toMatchObject([
      { onFailureArn: "" },
    ]);
  });

  it("changes nothing when one part is wrong", async () => {
    const { result, saved } = await update({ onSuccessKind: "sqs" }, null, {
      general: { memory: 512 },
    });
    expect(result.content[0].text).toContain("onSuccessArn: Send a valid value for onSuccessArn.");
    expect(saved).toEqual([]);
  });

  it("refuses one that doesn't exist", async () => {
    const { result, saved } = await update({ onFailureArn: QUEUE_ARN.replace("failed", "nope") });
    expect(result.content[0].text).toContain("not found");
    expect(saved).toEqual([]);
  });
});

describe("a version or alias", () => {
  const FN_ARN = "arn:aws:lambda:us-east-1:000000000000:function:fn";
  const never = async () => {
    throw new Error("must not be called");
  };
  const lambda = {
    getFunction: async () => ({ Configuration: { FunctionName: "fn", FunctionArn: FN_ARN } }),
    deleteFunctions: async ({ functions }: { functions: unknown[] }) => ({
      count: functions.length,
      failures: [],
    }),
    updateConfiguration: never,
    deployCode: never,
    getCodePackage: never,
    listRotationUses: async () => [],
  };
  const services = {
    lambda,
    cognito: { listTriggerUses: async () => [] },
    lambdaTriggers: { addTrigger: never },
  };

  it.each([
    ["lambda_update_function", { function: "fn:prod", general: { memory: 256 } }],
    ["lambda_deploy_code", { function: "fn:1", files: { "index.mjs": "x" } }],
    ["lambda_add_trigger", { function: `${FN_ARN}:prod`, bucket: "b" }],
  ])("%s refuses it instead of changing the whole function", async (name, input) => {
    const result = await kitRun(name, input, services);

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(
      `${input.function} is a version or alias. This works on the whole function: send fn.`,
    );
  });

  it.each(["fn:1", `${FN_ARN}:1`])(
    "lambda_delete_function keeps the function for %s",
    async (ref) => {
      const result = await kitRun("lambda_delete_function", { functions: [ref] }, services);

      expect(result.isError).toBe(true);
      expect(result.structuredContent).toMatchObject({ count: 0 });
      expect(result.structuredContent?.failures[0]).toContain("is a version or alias");
    },
  );
});

describe("Lambda results in the MCP shape", () => {
  const FN_ARN = "arn:aws:lambda:us-east-1:000000000000:function:fn";
  const configuration = {
    FunctionName: "fn",
    FunctionArn: FN_ARN,
    Runtime: "nodejs22.x",
    Handler: "index.handler",
    MemorySize: 128,
    Timeout: 3,
    LastModified: "2026-12-18T00:00:00.000+0000",
    State: "Active",
    Environment: { Variables: {} },
  };
  const mapping = {
    UUID: "u1",
    EventSourceArn: "arn:aws:sqs:us-east-1:000000000000:orders",
    BatchSize: 10,
    State: "Enabled",
  };
  const services = {
    region: "us-east-1",
    lambda: {
      getFunction: async () => ({ Configuration: configuration }),
      getAsyncInvocation: async () => ({}),
      listFunctions: async () => [configuration],
      listMappings: async () => [mapping],
      editMapping: async () => undefined,
      setMappingEnabled: async () => undefined,
    },
    lambdaTriggers: {
      listTriggers: async () => [
        { id: "mapping:u1", source: "sqs", resource: "orders", details: "x", mapping },
        {
          id: "s3:b:1",
          source: "s3",
          resource: "b",
          details: "y",
          href: "/eventbridge/rules/x",
        },
      ],
    },
  };

  it("shows what lambda_update_function can set and why a function failed", async () => {
    const failed = {
      ...configuration,
      Description: "Processes orders",
      KMSKeyArn: "arn:aws:kms:us-east-1:000000000000:key/k1",
      PackageType: "Zip",
      State: "Failed",
      StateReason: "The role cannot be assumed",
      LastUpdateStatus: "Failed",
      LastUpdateStatusReason: "Bad code",
    };
    const { structuredContent } = await kitRun(
      "lambda_read_function",
      { method: "get", function: "fn" },
      {
        ...services,
        lambda: { ...services.lambda, getFunction: async () => ({ Configuration: failed }) },
      },
    );
    expect(structuredContent?.configuration).toMatchObject({
      description: "Processes orders",
      kmsKeyArn: failed.KMSKeyArn,
      packageType: "Zip",
      stateReason: "The role cannot be assumed",
      lastUpdateStatus: "Failed",
      lastUpdateStatusReason: "Bad code",
    });
  });

  it("leaves out a successful last update", async () => {
    const { structuredContent } = await kitRun(
      "lambda_read_function",
      { method: "get", function: "fn" },
      {
        ...services,
        lambda: {
          ...services.lambda,
          getFunction: async () => ({
            Configuration: { ...configuration, LastUpdateStatus: "Successful" },
          }),
        },
      },
    );
    expect(structuredContent?.configuration).not.toHaveProperty("lastUpdateStatus");
  });

  it("returns the updated function in the same shape as get", async () => {
    const { structuredContent } = await kitRun(
      "lambda_update_function",
      { function: "fn", general: { memory: 256 } },
      {
        ...services,
        lambda: { ...services.lambda, updateConfiguration: async () => undefined },
      },
    );
    expect(structuredContent?.configuration).toMatchObject({ function: "fn", memory: 128 });
    expect(structuredContent?.configuration).not.toHaveProperty("FunctionName");
  });

  it("shows the filter patterns in the shape lambda_update_trigger takes", async () => {
    const pattern = '{"body":{"status":["paid"]}}';
    const filtered = { ...mapping, FilterCriteria: { Filters: [{ Pattern: pattern }] } };
    const { structuredContent } = await kitRun(
      "lambda_read_function",
      { method: "triggers", function: "fn" },
      {
        ...services,
        lambdaTriggers: {
          listTriggers: async () => [
            {
              id: "mapping:u1",
              source: "sqs",
              resource: "orders",
              details: "x",
              mapping: filtered,
            },
          ],
        },
      },
    );
    expect(structuredContent?.triggers[0].filterPatterns).toEqual([{ pattern }]);
  });

  it("keeps the warning of a trigger row", async () => {
    const { structuredContent } = await kitRun(
      "lambda_read_function",
      { method: "triggers", function: "fn" },
      {
        ...services,
        lambdaTriggers: {
          listTriggers: async () => [
            {
              id: "apigw:a:1",
              source: "apigateway",
              resource: "api",
              details: "GET /",
              warning: "No invoke permission for API Gateway",
            },
          ],
        },
      },
    );
    expect(structuredContent?.triggers[0].warning).toBe("No invoke permission for API Gateway");
  });

  it.each([FN_ARN, `${FN_ARN}:prod`, "fn:prod"])(
    "links %s to the function by name",
    async (ref) => {
      const result = await kitRun(
        "lambda_read_function",
        { method: "get", function: ref },
        services,
      );
      expect(result.structuredContent?.consoleUrl).toBe("/lambda/functions/fn?tab=configuration");
    },
  );

  it("returns the configuration camelCase without empty fields", async () => {
    const { structuredContent } = await kitRun(
      "lambda_read_function",
      { method: "get", function: "fn" },
      services,
    );
    expect(structuredContent?.configuration).toEqual({
      function: "fn",
      arn: FN_ARN,
      runtime: "nodejs22.x",
      handler: "index.handler",
      memory: 128,
      timeout: 3,
      lastModified: configuration.LastModified,
      state: "Active",
      logGroup: "/aws/lambda/fn",
    });
  });

  it("lists functions without PascalCase keys", async () => {
    const { structuredContent } = await kitRun(
      "lambda_read_function",
      { method: "list" },
      services,
    );
    expect(structuredContent?.items).toEqual([
      {
        function: "fn",
        runtime: "nodejs22.x",
        memory: 128,
        timeout: 3,
        lastModified: configuration.LastModified,
        state: "Active",
      },
    ]);
  });

  const triggerKeys = ["batchSize", "consoleUrl", "details", "enabled", "id", "resource", "source"];

  it("returns trigger rows with a consoleUrl and no raw mapping", async () => {
    const { structuredContent } = await kitRun(
      "lambda_read_function",
      { method: "triggers", function: "fn" },
      services,
    );
    const [queue, bucket] = structuredContent!.triggers;
    expect(Object.keys(queue).sort()).toEqual(triggerKeys);
    expect(queue).toMatchObject({ enabled: true, batchSize: 10 });
    expect(bucket).not.toHaveProperty("mapping");
    expect(bucket.consoleUrl).toBe("/eventbridge/rules/x");
    expect(queue.consoleUrl).toBe("/lambda/functions/fn?tab=triggers");
  });

  it("returns lambda_update_trigger as one trigger row", async () => {
    const { structuredContent } = await kitRun(
      "lambda_update_trigger",
      { function: "fn", id: "mapping:u1", enabled: false },
      services,
    );
    const { consoleUrl, ...row } = structuredContent ?? {};
    expect(Object.keys({ ...row, consoleUrl }).sort()).toEqual(triggerKeys);
    expect(consoleUrl).toBe("/lambda/functions/fn?tab=triggers");
  });
});

describe("lambda_read_function logs", () => {
  it.each([
    ["agt-boom", true],
    ['"agt-boom"', false],
  ])("warns about the unquoted term in %s: %s", async (filterPattern, warns) => {
    const result = await kitRun(
      "lambda_read_function",
      { method: "logs", function: "fn", filterPattern },
      {
        lambda: { getFunction: async () => ({ Configuration: { FunctionName: "fn" } }) },
        logs: { listLogEvents: async () => [] },
        region: "us-east-1",
      },
    );

    expect(result.isError).toBeFalsy();
    expect("warning" in (result.structuredContent ?? {})).toBe(warns);
  });
});
