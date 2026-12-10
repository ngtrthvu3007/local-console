import { describe, expect, it, vi } from "vitest";
import { CreateFunctionCommand, LambdaClient, ListFunctionsCommand } from "@aws-sdk/client-lambda";
import { createFunction } from "#services/lambda/operations/functions.ts";
import { createFunctionSchema } from "#services/lambda/schemas.ts";

const INPUT = {
  name: "orders",
  runtime: "nodejs22.x",
  handler: "index.handler",
  memory: 128,
  timeout: 3,
  zipFile: new Uint8Array(),
} as const;

function clientWith(functionNames: string[]) {
  const lambda = new LambdaClient({ region: "us-east-1" });
  const spy = vi
    .spyOn(lambda, "send")
    .mockImplementation(async (command) =>
      command instanceof ListFunctionsCommand
        ? { Functions: functionNames.map((FunctionName) => ({ FunctionName })) }
        : {},
    );
  return { lambda, spy };
}

async function sentInput(environment?: Record<string, string>) {
  const { lambda, spy } = clientWith([]);
  await createFunction(lambda, { ...INPUT, environment });

  const command = spy.mock.calls.map(([sent]) => sent).at(-1);
  expect(command).toBeInstanceOf(CreateFunctionCommand);
  return (command as CreateFunctionCommand).input;
}

describe("createFunction", () => {
  it("refuses a name that is taken", async () => {
    const { lambda, spy } = clientWith(["orders"]);
    await expect(createFunction(lambda, INPUT)).rejects.toThrow(
      "A function named orders already exists.",
    );
    expect(spy.mock.calls.some(([sent]) => sent instanceof CreateFunctionCommand)).toBe(false);
  });

  it("sends the environment variables", async () => {
    expect((await sentInput({ STAGE: "local" })).Environment).toEqual({
      Variables: { STAGE: "local" },
    });
  });

  it("sends no environment when there is none", async () => {
    expect((await sentInput()).Environment).toBeUndefined();
  });
});

describe("createFunctionSchema environment", () => {
  const values = { name: "orders", runtime: "nodejs22.x", memory: "128", timeout: "3" };

  it("rejects keys the Configuration tab rejects", () => {
    const result = createFunctionSchema.safeParse({
      ...values,
      environment: [{ key: "AWS_REGION", value: "x" }],
    });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]).toMatchObject({
      path: ["environment", 0, "key"],
      message: "Reserved by Lambda.",
    });
  });
});
