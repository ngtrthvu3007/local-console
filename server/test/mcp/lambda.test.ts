import { describe, expect, it } from "vitest";
import { z } from "zod";
import { DEFAULT_BATCH_SIZES } from "@localconsole/core/lambda";
import { MCP_MAX_TEXT_CHARS } from "../../src/mcp/constants.ts";
import { LAMBDA_TOOLS, TRIGGER_NOT_FOUND } from "../../src/mcp/tools/lambda.ts";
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

describe("lambda_add_trigger queue", () => {
  const ARN = "arn:aws:sqs:us-east-1:000000000000:orders";

  const addWith = async (queue: string) => {
    const added: unknown[] = [];
    await kitRun(
      "lambda_add_trigger",
      { function: "f", source: "sqs", queue },
      {
        lambda: {
          getFunction: async () => ({ Configuration: { FunctionName: "f", FunctionArn: "arn:f" } }),
        },
        sqs: {
          getQueue: async (name: string) => ({ arn: `arn:aws:sqs:us-east-1:000000000000:${name}` }),
        },
        lambdaTriggers: {
          addTrigger: async (_fn: unknown, values: unknown) => {
            added.push(values);
            return { UUID: "u" };
          },
        },
      },
    );
    return added;
  };

  it("turns a queue name into its ARN and keeps an ARN", async () => {
    expect(await addWith("orders")).toMatchObject([{ queueArn: ARN }]);
    expect(await addWith(ARN)).toMatchObject([{ queueArn: ARN }]);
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

  it("cuts a long response and drops parsedBody", async () => {
    const body = JSON.stringify({
      statusCode: 200,
      body: JSON.stringify("x".repeat(MCP_MAX_TEXT_CHARS)),
    });
    const { structuredContent } = await invokeWith(body);
    expect(structuredContent).toMatchObject({ truncated: true });
    expect(structuredContent?.response).toHaveLength(MCP_MAX_TEXT_CHARS);
    expect(structuredContent).not.toHaveProperty("parsedBody");
  });

  it("parses the body of a short response", async () => {
    const { structuredContent } = await invokeWith(JSON.stringify({ body: "{}" }));
    expect(structuredContent).not.toHaveProperty("truncated");
    expect(structuredContent).toHaveProperty("parsedBody");
  });
});
