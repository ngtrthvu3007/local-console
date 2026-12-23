import { describe, expect, it } from "vitest";
import {
  ADD_TARGET_DEFAULTS,
  DEFAULT_EVENT_PATTERN,
  SEND_EVENT_DEFAULTS,
  addTargetSchema,
  ruleFormValues,
  sendEventsSchema,
  targetFormOf,
  toAddTargetInput,
  type Rule,
} from "#services/eventbridge/index.ts";

const REGION = "us-east-1";
const QUEUE = "arn:aws:sqs:us-east-1:0:orders.fifo";
const PLAIN_QUEUE = "arn:aws:sqs:us-east-1:0:orders";
const CLUSTER = "arn:aws:ecs:us-east-1:0:cluster/app";

describe("ruleFormValues", () => {
  it("defaults to an enabled event pattern rule", () => {
    expect(ruleFormValues("default")).toEqual({
      bus: "default",
      name: "",
      description: "",
      type: "pattern",
      eventPattern: DEFAULT_EVENT_PATTERN,
      scheduleExpression: "",
      enabled: true,
    });
  });

  it("takes the type from an existing schedule rule", () => {
    const existing: Rule = {
      name: "tick",
      bus: "default",
      arn: "a",
      scheduleExpression: "rate(5 minutes)",
      enabled: false,
    };
    expect(ruleFormValues("default", existing)).toMatchObject({
      name: "tick",
      type: "schedule",
      scheduleExpression: "rate(5 minutes)",
      enabled: false,
    });
  });
});

describe("add target", () => {
  const options = (fifoArns: string[]) => ({ fifoArns: new Set(fifoArns), region: REGION });

  it("accepts the defaults once an arn is chosen", () => {
    const schema = addTargetSchema(new Set());
    expect(schema.safeParse(ADD_TARGET_DEFAULTS).success).toBe(false);
    expect(schema.safeParse({ ...ADD_TARGET_DEFAULTS, arn: PLAIN_QUEUE }).success).toBe(true);
  });

  it("sends a message group id only for a FIFO queue", () => {
    const fifo = addTargetSchema(new Set([QUEUE])).parse({
      ...ADD_TARGET_DEFAULTS,
      kind: "sqs",
      arn: QUEUE,
      groupId: "g1",
    });
    expect(toAddTargetInput(fifo, options([QUEUE]))).toMatchObject({
      arn: QUEUE,
      id: "sqs-orders.fifo",
      messageGroupId: "g1",
    });

    const plain = addTargetSchema(new Set()).parse({
      ...ADD_TARGET_DEFAULTS,
      kind: "sqs",
      arn: PLAIN_QUEUE,
    });
    expect(toAddTargetInput(plain, options([])).messageGroupId).toBeUndefined();
  });

  it("builds the ECS target and puts the family in the id", () => {
    const values = addTargetSchema(new Set()).parse({
      ...ADD_TARGET_DEFAULTS,
      kind: "ecs",
      arn: CLUSTER,
      taskFamily: "web",
      taskRevision: "2",
      subnets: ["subnet-1"],
    });
    const input = toAddTargetInput(values, options([]));
    expect(input.id).toBe("ecs-app-web");
    expect(input.ecs).toMatchObject({
      taskDefinitionArn: "arn:aws:ecs:us-east-1:000000000000:task-definition/web:2",
      subnets: ["subnet-1"],
    });
  });
});

describe("input transformer and dead-letter queue", () => {
  const options = { fifoArns: new Set([QUEUE]), region: REGION };
  const transformer = {
    ...ADD_TARGET_DEFAULTS,
    kind: "sqs" as const,
    arn: PLAIN_QUEUE,
    inputMode: "transformer" as const,
    inputPaths: '{"id":"$.detail.orderId"}',
    inputTemplate: '{"order": <id>, "note": "id <id>"}',
  };
  const errorsOf = (values: object) =>
    addTargetSchema(new Set([QUEUE]))
      .safeParse(values)
      .error?.issues.map((issue) => issue.path.join("."));

  it("maps the transformer, DLQ and retries to the target, and back to the form", () => {
    const values = addTargetSchema(new Set([QUEUE])).parse({
      ...transformer,
      deadLetterArn: "arn:aws:sqs:us-east-1:0:dlq",
      retryAttempts: "0",
    });
    const input = toAddTargetInput(values, options);
    expect(input).toMatchObject({
      inputTransformer: {
        InputPathsMap: { id: "$.detail.orderId" },
        InputTemplate: transformer.inputTemplate,
      },
      deadLetterArn: "arn:aws:sqs:us-east-1:0:dlq",
      retryAttempts: 0,
    });

    const form = targetFormOf(
      {
        Id: input.id,
        Arn: input.arn,
        InputTransformer: input.inputTransformer,
        DeadLetterConfig: { Arn: input.deadLetterArn },
        RetryPolicy: { MaximumRetryAttempts: 0 },
      },
      "sqs",
    );
    expect(form).toMatchObject({
      inputMode: "transformer",
      inputTemplate: transformer.inputTemplate,
      deadLetterArn: "arn:aws:sqs:us-east-1:0:dlq",
      retryAttempts: "0",
    });
    expect(JSON.parse(form.inputPaths)).toEqual({ id: "$.detail.orderId" });
  });

  it("sends the matched event and AWS's retry default when nothing is set", () => {
    const values = addTargetSchema(new Set()).parse({ ...ADD_TARGET_DEFAULTS, arn: PLAIN_QUEUE });
    expect(toAddTargetInput(values, options)).toMatchObject({
      inputTransformer: undefined,
      deadLetterArn: undefined,
      retryAttempts: 185,
    });
  });

  it("blocks a template that isn't JSON once filled, bad paths, a FIFO DLQ and too many retries", () => {
    expect(errorsOf({ ...transformer, inputTemplate: '{"order": <id>' })).toEqual([
      "inputTemplate",
    ]);
    expect(errorsOf({ ...transformer, inputTemplate: "" })).toEqual(["inputTemplate"]);
    expect(errorsOf({ ...transformer, inputTemplate: "Order <id> created" })).toBeUndefined();
    expect(errorsOf({ ...transformer, inputPaths: '{"id":"detail.orderId"}' })).toEqual([
      "inputPaths",
    ]);
    expect(errorsOf({ ...transformer, inputPaths: "[]" })).toEqual(["inputPaths"]);
    expect(errorsOf({ ...transformer, deadLetterArn: QUEUE })).toEqual(["deadLetterArn"]);
    expect(errorsOf({ ...transformer, retryAttempts: "186" })).toEqual(["retryAttempts"]);
  });

  it.each([
    [
      "constant",
      { Input: '{"job":"nightly"}' },
      { constantInput: '{"job":"nightly"}' },
      { input: '{"job":"nightly"}', inputPath: undefined },
    ],
    [
      "path",
      { InputPath: "$.detail" },
      { inputPath: "$.detail" },
      { input: undefined, inputPath: "$.detail" },
    ],
  ])("opens a %s input as it is, and sends it back alone", (mode, target, fields, sent) => {
    const form = targetFormOf({ Id: "t", Arn: PLAIN_QUEUE, ...target }, "sqs");
    expect(form).toMatchObject({ inputMode: mode, ...fields });

    const input = toAddTargetInput(addTargetSchema(new Set()).parse(form), options);
    expect(input).toMatchObject({ inputTransformer: undefined, ...sent });
  });

  it("sends no input when the matched event is chosen over a constant", () => {
    const form = targetFormOf({ Id: "t", Arn: PLAIN_QUEUE, Input: "{}" }, "sqs");
    const values = addTargetSchema(new Set()).parse({ ...form, inputMode: "matched" });
    expect(toAddTargetInput(values, options)).toMatchObject({ input: undefined });
  });

  it("blocks a constant that isn't JSON and a path that isn't a JSONPath", () => {
    const constant = { ...transformer, inputMode: "constant" };
    expect(errorsOf({ ...constant, constantInput: '{"a":' })).toEqual(["constantInput"]);
    expect(errorsOf({ ...constant, constantInput: " " })).toEqual(["constantInput"]);
    expect(errorsOf({ ...constant, constantInput: '"text"' })).toBeUndefined();
    const path = { ...transformer, inputMode: "path" };
    expect(errorsOf({ ...path, inputPath: "detail" })).toEqual(["inputPath"]);
    expect(errorsOf({ ...path, inputPath: "$.detail" })).toBeUndefined();
  });
});

describe("SEND_EVENT_DEFAULTS", () => {
  it("is valid once a detail type is entered", () => {
    expect(sendEventsSchema.safeParse(SEND_EVENT_DEFAULTS).success).toBe(false);
    expect(
      sendEventsSchema.safeParse({ ...SEND_EVENT_DEFAULTS, detailType: "OrderCreated" }).success,
    ).toBe(true);
  });
});
