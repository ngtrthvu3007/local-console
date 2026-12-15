import { describe, expect, it } from "vitest";
import {
  ADD_TARGET_DEFAULTS,
  DEFAULT_EVENT_PATTERN,
  SEND_EVENT_DEFAULTS,
  addTargetSchema,
  ruleFormValues,
  sendEventsSchema,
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

describe("SEND_EVENT_DEFAULTS", () => {
  it("is valid once a detail type is entered", () => {
    expect(sendEventsSchema.safeParse(SEND_EVENT_DEFAULTS).success).toBe(false);
    expect(
      sendEventsSchema.safeParse({ ...SEND_EVENT_DEFAULTS, detailType: "OrderCreated" }).success,
    ).toBe(true);
  });
});
