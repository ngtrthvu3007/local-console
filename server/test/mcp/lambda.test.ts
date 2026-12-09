import { describe, expect, it } from "vitest";
import { z } from "zod";
import { LAMBDA_TOOLS } from "../../src/mcp/tools/lambda.ts";

const tool = (name: string) => LAMBDA_TOOLS.tools.find((candidate) => candidate.name === name)!;
const namesWith = (hint: "readOnlyHint" | "destructiveHint") =>
  LAMBDA_TOOLS.tools.filter((candidate) => candidate.annotations[hint]).map((item) => item.name);
const parse = (name: string, input: unknown) => tool(name).inputSchema.safeParse(input);
const messagesOf = (name: string, input: unknown) =>
  parse(name, input).error?.issues.map((issue) => issue.message);

describe("Lambda tools", () => {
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
      "lambda_deploy_code",
      "lambda_delete_trigger",
      "lambda_delete_function",
    ]);
  });

  it("needs a name for every read method except list", () => {
    expect(messagesOf("lambda_read_function", { method: "get" })).toEqual([
      'Enter name for method "get".',
    ]);
    expect(parse("lambda_read_function", { method: "list" }).success).toBe(true);
  });

  it("needs something to change on lambda_update_function", () => {
    expect(messagesOf("lambda_update_function", { name: "f" })).toEqual([
      "Send general, environment, kmsKeyArn or asyncInvocation.",
    ]);
    expect(parse("lambda_update_function", { name: "f", general: { memory: 256 } }).success).toBe(
      true,
    );
    expect(parse("lambda_update_function", { name: "f", asyncInvocation: null }).success).toBe(
      true,
    );
  });

  it("takes environment variables as an object and checks them like the form", () => {
    const created = parse("lambda_create_function", { name: "f", environment: { A: "1" } });
    expect(created.data).toMatchObject({ environment: [{ key: "A", value: "1" }], memory: 128 });
    expect(
      messagesOf("lambda_create_function", { name: "f", environment: { AWS_REGION: "x" } }),
    ).toEqual(["Reserved by Lambda."]);
  });

  it("takes payload or template on lambda_invoke_function, not both", () => {
    expect(
      messagesOf("lambda_invoke_function", { name: "f", payload: "{}", template: "Hello world" }),
    ).toEqual(["Send payload or template, not both."]);
    expect(parse("lambda_invoke_function", { name: "f", template: "Nope" }).success).toBe(false);
    expect(parse("lambda_invoke_function", { name: "f", template: "S3 Put" }).success).toBe(true);
    expect(parse("lambda_invoke_function", { name: "f", payload: "{oops" }).success).toBe(false);
  });

  it("only edits queue and stream triggers", () => {
    expect(
      messagesOf("lambda_update_trigger", { functionName: "f", id: "s3:b:0", batchSize: 5 }),
    ).toEqual(["Only queue and stream triggers can be edited."]);
    expect(
      parse("lambda_update_trigger", { functionName: "f", id: "mapping:u", batchSize: 5 }).success,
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
      parse("lambda_add_trigger", { functionName: "f", source: "dynamodb", table: "t" }).data,
    ).not.toHaveProperty("batchSize");
  });
});
