import { describe, expect, it } from "vitest";
import type { EventBridgeClient } from "@aws-sdk/client-eventbridge";
import {
  DEFAULT_BUS_DELETE_MESSAGE,
  SELF_TARGET_MESSAGE,
  busNotFoundMessage,
} from "#services/eventbridge/constants.ts";
import { deleteBuses, putEvent } from "#services/eventbridge/operations/buses.ts";
import { addTarget, putRule } from "#services/eventbridge/operations/rules.ts";

const ORDERS_ARN = "arn:aws:events:us-east-1:0:event-bus/orders";

const fakeEvents = () => {
  const sent: { name: string; input: Record<string, unknown> }[] = [];
  const events = {
    send: async (command: { constructor: { name: string }; input: Record<string, unknown> }) => {
      sent.push({ name: command.constructor.name, input: command.input });
      switch (command.constructor.name) {
        case "ListEventBusesCommand":
          return { EventBuses: [{ Name: "default" }, { Name: "orders" }] };
        case "PutEventsCommand":
          return { FailedEntryCount: 0, Entries: [{ EventId: "evt-1" }] };
        case "PutTargetsCommand":
          return { FailedEntryCount: 0 };
        default:
          return { Rules: [], Targets: [] };
      }
    },
  } as unknown as EventBridgeClient;
  return { events, sent };
};

const event = (bus: string) => ({ bus, source: "my.app", detailType: "T", detail: "{}" });

describe("putEvent", () => {
  it("rejects a bus that does not exist, by name or ARN, without sending", async () => {
    const { events, sent } = fakeEvents();
    await expect(putEvent(events, event("ghost"))).rejects.toThrow(busNotFoundMessage("ghost"));
    const ghostArn = "arn:aws:events:us-east-1:0:event-bus/ghost";
    await expect(putEvent(events, event(ghostArn))).rejects.toThrow(busNotFoundMessage(ghostArn));
    expect(sent.some(({ name }) => name === "PutEventsCommand")).toBe(false);
  });

  it("sends to an existing bus", async () => {
    const { events } = fakeEvents();
    expect(await putEvent(events, event("orders"))).toBe("evt-1");
    expect(await putEvent(events, event(ORDERS_ARN))).toBe("evt-1");
  });

  it("states the exact message", () => {
    expect(busNotFoundMessage("x")).toBe("Event bus x doesn't exist.");
  });
});

describe("addTarget", () => {
  it("rejects the rule's own bus", async () => {
    const { events, sent } = fakeEvents();
    await expect(addTarget(events, "orders", "r", { arn: ORDERS_ARN, id: "t" })).rejects.toThrow(
      SELF_TARGET_MESSAGE,
    );
    expect(sent).toHaveLength(0);
  });

  it("allows another bus", async () => {
    const { events, sent } = fakeEvents();
    await addTarget(events, "default", "r", { arn: ORDERS_ARN, id: "t" });
    expect(sent.map(({ name }) => name)).toEqual(["PutTargetsCommand"]);
  });

  it("keeps on edit what the form doesn't hold, and sends only the input it is given", async () => {
    const { events, sent } = fakeEvents();
    const existing = {
      Id: "t",
      Arn: ORDERS_ARN,
      Input: '{"fixed":true}',
      RetryPolicy: { MaximumRetryAttempts: 3, MaximumEventAgeInSeconds: 600 },
      DeadLetterConfig: { Arn: "arn:aws:sqs:us-east-1:0:old-dlq" },
    };

    await addTarget(
      events,
      "default",
      "r",
      { arn: ORDERS_ARN, id: "t", input: '{"fixed":true}', retryAttempts: 5 },
      existing,
    );
    expect(sent[0].input.Targets).toEqual([
      {
        Id: "t",
        Arn: ORDERS_ARN,
        Input: '{"fixed":true}',
        RetryPolicy: { MaximumRetryAttempts: 5, MaximumEventAgeInSeconds: 600 },
      },
    ]);

    await addTarget(events, "default", "r", { arn: ORDERS_ARN, id: "t" }, existing);
    expect(sent[1].input.Targets).toEqual([expect.objectContaining({ Input: undefined })]);

    const inputTransformer = { InputTemplate: '"<id>"', InputPathsMap: { id: "$.id" } };
    await addTarget(
      events,
      "default",
      "r",
      { arn: ORDERS_ARN, id: "t", inputTransformer },
      existing,
    );
    expect(sent[2].input.Targets).toEqual([
      expect.objectContaining({ InputTransformer: inputTransformer, Input: undefined }),
    ]);
  });

  it("keeps the role and the ECS settings the form doesn't have on edit", async () => {
    const { events, sent } = fakeEvents();
    const clusterArn = "arn:aws:ecs:us-east-1:0:cluster/app";
    const existing = {
      Id: "t",
      Arn: clusterArn,
      RoleArn: "arn:aws:iam::0:role/real",
      EcsParameters: {
        TaskDefinitionArn: "arn:aws:ecs:us-east-1:0:task-definition/worker:1",
        TaskCount: 1,
        PlatformVersion: "1.4.0",
        LaunchType: "FARGATE" as const,
        NetworkConfiguration: {
          awsvpcConfiguration: { Subnets: ["subnet-a"], AssignPublicIp: "ENABLED" as const },
        },
      },
    };
    const ecs = {
      taskDefinitionArn: existing.EcsParameters.TaskDefinitionArn,
      subnets: ["subnet-a"],
      securityGroups: [],
    };

    await addTarget(
      events,
      "default",
      "r",
      { arn: clusterArn, id: "t", ecs, retryAttempts: 2 },
      existing,
    );
    expect(sent[0].input.Targets).toEqual([
      expect.objectContaining({
        RoleArn: "arn:aws:iam::0:role/real",
        EcsParameters: expect.objectContaining({
          PlatformVersion: "1.4.0",
          NetworkConfiguration: {
            awsvpcConfiguration: { Subnets: ["subnet-a"], AssignPublicIp: "ENABLED" },
          },
        }),
      }),
    ]);
  });
});

describe("putRule", () => {
  const input = {
    bus: "default",
    name: "r",
    description: "new",
    type: "schedule" as const,
    eventPattern: "",
    scheduleExpression: "rate(1 day)",
    enabled: true,
  };
  const existing = {
    name: "r",
    bus: "default",
    arn: "",
    enabled: true,
    scheduleExpression: "rate(1 day)",
  };

  it("keeps the pattern of a rule that also has a schedule", async () => {
    const { events, sent } = fakeEvents();
    await putRule(events, input, { ...existing, eventPattern: "{}" });
    expect(sent[0].input).toMatchObject({ EventPattern: "{}", ScheduleExpression: "rate(1 day)" });
  });

  it("drops the schedule when a schedule rule becomes a pattern rule", async () => {
    const { events, sent } = fakeEvents();
    await putRule(events, { ...input, type: "pattern", eventPattern: "{}" }, existing);
    expect(sent[0].input).toMatchObject({ EventPattern: "{}", ScheduleExpression: undefined });
  });
});

describe("deleteBuses", () => {
  it("refuses the default bus before touching its rules and still deletes others", async () => {
    const { events, sent } = fakeEvents();
    const result = await deleteBuses(events, [{ name: "default" }, { name: "orders" }]);
    expect(result.count).toBe(1);
    expect(result.failures).toEqual([expect.stringContaining(DEFAULT_BUS_DELETE_MESSAGE)]);
    expect(
      sent.some(
        ({ name, input }) => name === "ListRulesCommand" && input.EventBusName === "default",
      ),
    ).toBe(false);
  });
});
