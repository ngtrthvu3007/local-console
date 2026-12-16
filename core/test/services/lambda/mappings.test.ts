import { describe, expect, it, vi } from "vitest";
import {
  CreateEventSourceMappingCommand,
  LambdaClient,
  ListEventSourceMappingsCommand,
} from "@aws-sdk/client-lambda";
import { assertEditable } from "#services/lambda/helpers.ts";
import { DEFAULT_MAPPING_OPTIONS } from "#services/lambda/mappingOptions.ts";
import {
  createQueueTrigger,
  createStreamTrigger,
  editMapping,
} from "#services/lambda/operations/mappings.ts";

const QUEUE_ARN = "arn:aws:sqs:us-east-1:000000000000:orders";
const STREAM_ARN = "arn:aws:kinesis:us-east-1:000000000000:stream/clicks";
const FUNCTION_ARN = "arn:aws:lambda:us-east-1:000000000000:function:fn";

function clientWith(existingFunctionArns: string[]) {
  const lambda = new LambdaClient({ region: "us-east-1" });
  const send = vi
    .spyOn(lambda, "send")
    .mockImplementation(async (command) =>
      command instanceof ListEventSourceMappingsCommand
        ? { EventSourceMappings: existingFunctionArns.map((FunctionArn) => ({ FunctionArn })) }
        : { UUID: "new" },
    );
  return { lambda, send };
}

const created = (send: ReturnType<typeof clientWith>["send"]) =>
  send.mock.calls.some(([command]) => command instanceof CreateEventSourceMappingCommand);

const queueInput = {
  functionName: "fn",
  queueArn: QUEUE_ARN,
  batchSize: 10,
  enabled: true,
  ...DEFAULT_MAPPING_OPTIONS,
};

describe("createQueueTrigger / createStreamTrigger", () => {
  it("refuses a second trigger for the same source and function", async () => {
    const { lambda, send } = clientWith([FUNCTION_ARN]);
    await expect(createQueueTrigger(lambda, queueInput)).rejects.toThrow(
      "fn: Already has a trigger for this source.",
    );
    await expect(
      createStreamTrigger(lambda, {
        ...queueInput,
        streamArn: STREAM_ARN,
        startingPosition: "LATEST",
      }),
    ).rejects.toThrow("fn: Already has a trigger for this source.");
    expect(created(send)).toBe(false);
  });

  it("knows the function by its ARN too", async () => {
    const { lambda } = clientWith([FUNCTION_ARN]);
    await expect(
      createQueueTrigger(lambda, { ...queueInput, functionName: FUNCTION_ARN }),
    ).rejects.toThrow("Already has a trigger for this source.");
  });

  it("creates the mapping when another function uses the source", async () => {
    const { lambda, send } = clientWith([`${FUNCTION_ARN}-other`]);
    await expect(createQueueTrigger(lambda, queueInput)).resolves.toEqual({ UUID: "new" });
    expect(created(send)).toBe(true);
  });
});

describe("assertEditable", () => {
  it("allows only queue and stream triggers", () => {
    expect(() => assertEditable("s3")).toThrow("Only queue and stream triggers can be edited.");
    expect(() => assertEditable("sns")).toThrow("Only queue and stream triggers can be edited.");
    expect(() => assertEditable("sqs")).not.toThrow();
    expect(() => assertEditable("kinesis")).not.toThrow();
  });

  it("guards editMapping", () => {
    const { lambda } = clientWith([]);
    expect(() =>
      editMapping(lambda, {
        uuid: "u",
        source: "s3",
        batchSize: 1,
        options: DEFAULT_MAPPING_OPTIONS,
      }),
    ).toThrow("Only queue and stream triggers can be edited.");
  });
});
