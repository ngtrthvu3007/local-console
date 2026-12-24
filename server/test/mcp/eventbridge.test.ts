import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  AT_DESCRIPTION,
  CRON_DESCRIPTION,
  FLEXIBLE_DESCRIPTION,
  INPUT_DESCRIPTION,
  LOCKED_TARGET_NOTE,
} from "@localconsole/core/eventbridge";
import { DEFAULT_GROUPS } from "../../src/mcp/constants.ts";
import { EVENTBRIDGE_TOOLS } from "../../src/mcp/tools/eventbridge.ts";
import { agentText } from "../../src/mcp/wording.ts";
import { failsWith, toolKit } from "./toolKit.ts";

const { tool, namesWith, messagesOf, run } = toolKit(EVENTBRIDGE_TOOLS);

const REGION = "us-east-1";
const BUS_ARN = "arn:aws:events:us-east-1:000000000000:event-bus/orders";
const QUEUE_ARN = "arn:aws:sqs:us-east-1:000000000000:audit.fifo";
const STANDARD_QUEUE_ARN = "arn:aws:sqs:us-east-1:000000000000:dlq";
const TASK_ARN = "arn:aws:ecs:us-east-1:000000000000:task-definition/worker:3";
const AUDIT_RULE = {
  name: "audit",
  bus: "default",
  arn: "arn:aws:events:us-east-1:000000000000:rule/audit",
  description: "Orders to audit",
  eventPattern: '{"source":["app.orders"]}',
  enabled: true,
  targets: 2,
};
const TICK_RULE = {
  name: "tick",
  bus: "default",
  arn: "arn:aws:events:us-east-1:000000000000:rule/tick",
  scheduleExpression: "rate(5 minutes)",
  enabled: false,
  targets: 0,
};
const SCHEDULE = {
  Name: "cleanup",
  GroupName: "default",
  Description: "Nightly",
  ScheduleExpression: "rate(5 minutes)",
  ScheduleExpressionTimezone: "UTC",
  State: "ENABLED",
  ActionAfterCompletion: "NONE",
  FlexibleTimeWindow: { Mode: "FLEXIBLE", MaximumWindowInMinutes: 10 },
  CreationDate: new Date("2026-12-01T00:00:00Z"),
  LastModificationDate: new Date("2026-12-02T00:00:00Z"),
  Target: {
    Arn: TASK_ARN.replace("task-definition/worker:3", "cluster/dev"),
    Input: '{"a":1}',
    EcsParameters: {
      TaskDefinitionArn: TASK_ARN,
      NetworkConfiguration: { awsvpcConfiguration: { Subnets: ["subnet-1"] } },
    },
  },
};

const calls: Record<string, unknown[]> = {};
const record = <T>(name: string, value: T) => {
  (calls[name] ??= []).push(value);
  return value;
};

const fakeEventBridge = (overrides: object = {}) => ({
  listBuses: async () => [
    { name: "default", arn: "arn:aws:events:us-east-1:000000000000:event-bus/default" },
    { name: "orders", arn: BUS_ARN },
  ],
  listRuleRows: async () => [AUDIT_RULE, TICK_RULE],
  getRule: async (_bus: string, name: string) => (name === "tick" ? TICK_RULE : AUDIT_RULE),
  listTargets: async () => [
    { Id: "sqs-audit", Arn: QUEUE_ARN, Input: '{"x":1}', SqsParameters: { MessageGroupId: "g" } },
    {
      Id: "ecs-dev-worker",
      Arn: "arn:aws:ecs:us-east-1:000000000000:cluster/dev",
      Input: '"plain text"',
      EcsParameters: {
        TaskDefinitionArn: TASK_ARN,
        NetworkConfiguration: {
          awsvpcConfiguration: { Subnets: ["subnet-1"], SecurityGroups: ["sg-1"] },
        },
      },
    },
    {
      Id: "bare",
      Arn: "arn:aws:lambda:us-east-1:000000000000:function:fn",
      InputTransformer: { InputPathsMap: { id: "$.id" }, InputTemplate: '{"order": <id>}' },
      DeadLetterConfig: { Arn: STANDARD_QUEUE_ARN },
      RetryPolicy: { MaximumRetryAttempts: 0 },
    },
  ],
  listSchedules: async (group?: string) => {
    record("listSchedules", group);
    return [
      {
        name: "cleanup",
        group: "default",
        arn: "arn:x",
        enabled: true,
        targetArn: "arn:aws:lambda:us-east-1:000000000000:function:fn",
      },
    ];
  },
  listScheduleGroups: async () => ["default", "jobs"],
  getSchedule: async (group: string, name: string) => {
    record("getSchedule", [group, name]);
    return SCHEDULE;
  },
  testPattern: async (input: unknown) => {
    record("testPattern", input);
    return true;
  },
  ...overrides,
});

const services = (overrides: object = {}, flociVersion = "2.6.0") => ({
  region: REGION,
  floci: { getInfo: async () => ({ version: flociVersion, services: {} }) },
  eventbridge: fakeEventBridge(overrides),
  sqs: {
    listQueues: async () => [
      { arn: QUEUE_ARN, fifo: true },
      { arn: "arn:std", fifo: false },
    ],
    getQueue: async (name: string) => ({ name, arn: `arn:aws:sqs:us-east-1:000000000000:${name}` }),
  },
  lambda: {
    getFunction: async (name: string) => ({
      Configuration: { FunctionArn: `arn:aws:lambda:us-east-1:000000000000:function:${name}` },
    }),
  },
  ecs: {
    getTaskDefinition: async (family: string) => (family === "worker" ? {} : null),
    getCluster: async (name: string) => ({
      clusterArn: `arn:aws:ecs:us-east-1:000000000000:cluster/${name}`,
    }),
  },
  ec2: {
    listNetworkOptions: async () => ({
      defaults: { subnets: ["subnet-default"], securityGroups: ["sg-default"] },
    }),
  },
});

const notFound = () => Object.assign(new Error("missing"), { name: "ResourceNotFoundException" });

describe("EventBridge tools", () => {
  it("has the read and write tools so far, as a group that is not on by default", () => {
    expect(EVENTBRIDGE_TOOLS.id).toBe("eventbridge");
    expect(EVENTBRIDGE_TOOLS.tools.map((item) => item.name)).toEqual([
      "eventbridge_read_bus",
      "eventbridge_read_rule",
      "eventbridge_read_schedule",
      "eventbridge_test_pattern",
      "eventbridge_create_bus",
      "eventbridge_delete_bus",
      "eventbridge_put_event",
      "eventbridge_put_rule",
      "eventbridge_set_rule_state",
      "eventbridge_delete_rule",
      "eventbridge_add_target",
      "eventbridge_remove_target",
      "eventbridge_create_schedule_group",
      "eventbridge_delete_schedule_group",
      "eventbridge_put_schedule",
      "eventbridge_set_schedule_state",
      "eventbridge_delete_schedule",
    ]);
    expect(DEFAULT_GROUPS).not.toContain(EVENTBRIDGE_TOOLS.id);
    expect(namesWith("readOnlyHint")).toHaveLength(4);
    expect(namesWith("destructiveHint")).toEqual([
      "eventbridge_delete_bus",
      "eventbridge_delete_rule",
      "eventbridge_remove_target",
      "eventbridge_delete_schedule_group",
      "eventbridge_delete_schedule",
    ]);
  });

  it("lists buses", async () => {
    const result = await run("eventbridge_read_bus", { method: "list" }, services());

    expect(result.structuredContent).toMatchObject({
      items: [{ bus: "default" }, { bus: "orders", arn: BUS_ARN }],
      consoleUrl: "/eventbridge/buses",
    });
  });

  it("lists the rules of the default bus", async () => {
    const result = await run("eventbridge_read_rule", { method: "list" }, services());

    expect(result.structuredContent).toEqual({
      items: [
        {
          rule: "audit",
          state: "ENABLED",
          type: "pattern",
          description: "Orders to audit",
          targets: 2,
        },
        { rule: "tick", state: "DISABLED", type: "schedule", targets: 0 },
      ],
      consoleUrl: "/eventbridge/rules",
    });
  });

  it("needs a rule for method get", () => {
    expect(messagesOf("eventbridge_read_rule", { method: "get" })).toEqual([
      'Enter rule for method "get".',
    ]);
  });

  it("gets a rule with its targets, parsing JSON input and dropping empty fields", async () => {
    const result = await run(
      "eventbridge_read_rule",
      { method: "get", bus: "orders", rule: "audit" },
      services(),
    );

    expect(result.structuredContent).toEqual({
      rule: "audit",
      state: "ENABLED",
      type: "pattern",
      description: "Orders to audit",
      arn: AUDIT_RULE.arn,
      eventPattern: { source: ["app.orders"] },
      targets: [
        { id: "sqs-audit", kind: "sqs", arn: QUEUE_ARN, input: { x: 1 }, messageGroupId: "g" },
        {
          id: "ecs-dev-worker",
          kind: "ecs",
          arn: "arn:aws:ecs:us-east-1:000000000000:cluster/dev",
          input: '"plain text"',
          ecs: { taskDefinition: "worker:3", subnets: ["subnet-1"], securityGroups: ["sg-1"] },
        },
        {
          id: "bare",
          kind: "lambda",
          arn: "arn:aws:lambda:us-east-1:000000000000:function:fn",
          inputPathsMap: { id: "$.id" },
          inputTemplate: '{"order": <id>}',
          deadLetterQueue: STANDARD_QUEUE_ARN,
          retryAttempts: 0,
        },
      ],
      consoleUrl: "/eventbridge/rules/orders/audit",
    });
  });

  it("lists schedules of every group when group is left out", async () => {
    calls.listSchedules = [];
    const result = await run("eventbridge_read_schedule", { method: "list" }, services());

    expect(calls.listSchedules).toEqual([undefined]);
    expect(result.structuredContent).toMatchObject({
      items: [
        {
          schedule: "cleanup",
          group: "default",
          state: "ENABLED",
          target: { kind: "lambda", arn: "arn:aws:lambda:us-east-1:000000000000:function:fn" },
        },
      ],
      consoleUrl: "/eventbridge/schedules",
    });
  });

  it("lists schedule groups without a schedule", async () => {
    const result = await run("eventbridge_read_schedule", { method: "groups" }, services());

    expect(result.structuredContent).toMatchObject({
      items: [{ group: "default" }, { group: "jobs" }],
    });
  });

  it("needs a schedule for method get only", () => {
    expect(messagesOf("eventbridge_read_schedule", { method: "get" })).toEqual([
      'Enter schedule for method "get".',
    ]);
    expect(messagesOf("eventbridge_read_schedule", { method: "groups" })).toBeUndefined();
  });

  it("gets a schedule from the default group with ISO dates", async () => {
    calls.getSchedule = [];
    const result = await run(
      "eventbridge_read_schedule",
      { method: "get", schedule: "cleanup" },
      services(),
    );

    expect(calls.getSchedule).toEqual([["default", "cleanup"]]);
    expect(result.structuredContent).toEqual({
      schedule: "cleanup",
      group: "default",
      description: "Nightly",
      expression: "rate(5 minutes)",
      timezone: "UTC",
      state: "ENABLED",
      actionAfterCompletion: "NONE",
      target: {
        kind: "ecs",
        arn: SCHEDULE.Target.Arn,
        input: { a: 1 },
        ecs: { taskDefinition: "worker:3", subnets: ["subnet-1"] },
      },
      flexibleWindow: { mode: "FLEXIBLE", minutes: 10 },
      createdAt: "2026-12-01T00:00:00.000Z",
      modifiedAt: "2026-12-02T00:00:00.000Z",
      consoleUrl: "/eventbridge/schedules/default/cleanup",
    });
  });

  it("wraps the sample event and reports the pattern limits", async () => {
    calls.testPattern = [];
    const pattern = { source: ["app"], detail: { x: [{ "anything-but": { wildcard: "a*" } }] } };
    const result = await run(
      "eventbridge_test_pattern",
      { pattern, event: { source: "app", "detail-type": "T", detail: {} } },
      services(),
    );
    const [sent] = calls.testPattern as { pattern: string; event: string }[];

    expect(sent.pattern).toBe(JSON.stringify(pattern));
    expect(JSON.parse(sent.event)).toMatchObject({
      source: "app",
      "detail-type": "T",
      region: REGION,
      account: "000000000000",
    });
    expect(result.structuredContent?.matched).toBe(true);
    expect(result.structuredContent?.limits).toHaveLength(1);
  });

  it("leaves the pattern limits out when the running Floci fixed them", async () => {
    const pattern = { source: [{ "anything-but": { wildcard: "a*" } }] };
    const result = await run(
      "eventbridge_test_pattern",
      { pattern, event: { source: "app" } },
      services({}, "2.7.0"),
    );

    expect(result.structuredContent).toEqual({ matched: true });
  });

  it("still tests the pattern when the Floci version can't be read", async () => {
    const pattern = { source: [{ "anything-but": { wildcard: "a*" } }] };
    const result = await run(
      "eventbridge_test_pattern",
      { pattern, event: { source: "app" } },
      {
        ...services(),
        floci: { getInfo: async () => Promise.reject(new Error("Floci didn't answer")) },
      },
    );

    expect(result.structuredContent).toEqual({ matched: true });
  });

  it("takes a pattern as text and leaves limits out when none applies", async () => {
    const result = await run(
      "eventbridge_test_pattern",
      { pattern: '{"source":["app"]}', event: '{"source":"app"}' },
      services(),
    );

    expect(result.structuredContent).toEqual({ matched: true });
  });

  it("rejects a pattern that is not a JSON object", async () => {
    const result = await run(
      "eventbridge_test_pattern",
      { pattern: "nope", event: { source: "app" } },
      services(),
    );

    expect(result.isError).toBe(true);
  });
});

describe("EventBridge write tools", () => {
  const sent = (name: string) => (calls[name] ??= []);
  const reset = (...names: string[]) => names.forEach((name) => (calls[name] = []));

  it("annotates the write and schedule tools", () => {
    const hints = (name: string) => tool(name).annotations;

    expect(hints("eventbridge_create_bus")).toMatchObject({ destructiveHint: false });
    expect(hints("eventbridge_put_event").idempotentHint).toBeUndefined();
    expect(hints("eventbridge_add_target").idempotentHint).toBeUndefined();
    expect(hints("eventbridge_put_rule").idempotentHint).toBe(true);
    expect(hints("eventbridge_set_rule_state").idempotentHint).toBe(true);
    expect(hints("eventbridge_create_schedule_group")).toMatchObject({ destructiveHint: false });
    expect(hints("eventbridge_delete_schedule_group").destructiveHint).toBe(true);
    expect(hints("eventbridge_delete_schedule").destructiveHint).toBe(true);
    expect(hints("eventbridge_put_schedule").idempotentHint).toBe(true);
    expect(hints("eventbridge_set_schedule_state").idempotentHint).toBe(true);
  });

  it("creates a bus and returns its ARN", async () => {
    reset("createBus");
    const result = await run(
      "eventbridge_create_bus",
      { bus: "orders" },
      services({
        createBus: async (name: string) => {
          record("createBus", name);
          return { EventBusArn: BUS_ARN };
        },
      }),
    );

    expect(sent("createBus")).toEqual(["orders"]);
    expect(result.structuredContent).toEqual({
      bus: "orders",
      arn: BUS_ARN,
      consoleUrl: "/eventbridge/buses",
    });
  });

  it("refuses to create the default bus with the form's message", async () => {
    await failsWith(
      run("eventbridge_create_bus", { bus: "default" }, services()),
      '"default" already exists.',
    );
  });

  it("deletes buses in bulk and says it removes their rules", async () => {
    reset("deleteBuses");
    const result = await run(
      "eventbridge_delete_bus",
      { buses: ["nope", "orders", "default"] },
      services({
        deleteBuses: async (buses: { name: string }[]) => {
          record(
            "deleteBuses",
            buses.map(({ name }) => name),
          );
          return { count: 1, failures: ["default: The default event bus can't be deleted."] };
        },
      }),
    );

    expect(sent("deleteBuses")).toEqual([["orders", "default"]]);
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      count: 1,
      failures: [
        "nope: Event bus nope not found.",
        "default: The default event bus can't be deleted.",
      ],
    });
    expect(tool("eventbridge_delete_bus").description).toContain("every rule and target");
  });

  it("puts an event with the form defaults, turning a detail object into JSON", async () => {
    reset("putEvent");
    const fake = {
      putEvent: async (input: unknown) => {
        record("putEvent", input);
        return "evt-1";
      },
    };
    const result = await run(
      "eventbridge_put_event",
      { detailType: "OrderCreated", detail: { id: 1 } },
      services(fake),
    );
    await run("eventbridge_put_event", { detailType: "T" }, services(fake));

    expect(sent("putEvent")).toEqual([
      { bus: "default", source: "my.app", detailType: "OrderCreated", detail: '{"id":1}' },
      { bus: "default", source: "my.app", detailType: "T", detail: '{\n  "message": "hello"\n}' },
    ]);
    await failsWith(
      run(
        "eventbridge_put_event",
        { bus: BUS_ARN.replace(REGION, "eu-west-1"), detailType: "T" },
        services(fake),
      ),
      "not found",
    );
    const arnResult = await run(
      "eventbridge_put_event",
      { bus: "arn:aws:events:us-east-1:000000000000:event-bus/orders", detailType: "T" },
      services(fake),
    );

    expect(arnResult.structuredContent).toMatchObject({
      consoleUrl: expect.stringContaining("bus=orders"),
    });
    expect(result.structuredContent).toMatchObject({ eventId: "evt-1" });
    expect(tool("eventbridge_put_event").description).toContain("peek the target queue");
  });

  describe("put_rule", () => {
    const put = (name: string, overrides: object = {}) =>
      services({
        putRule: async (input: unknown, existing: unknown) => {
          record(name, [input, existing]);
        },
        ...overrides,
      });
    const missing = { getRule: async () => Promise.reject(notFound()) };

    it("creates a pattern rule from an object", async () => {
      reset("create");
      const result = await run(
        "eventbridge_put_rule",
        { bus: "orders", rule: "audit", eventPattern: { source: ["app.orders"] } },
        put("create", missing),
      );

      expect(sent("create")).toEqual([
        [
          {
            bus: "orders",
            name: "audit",
            description: "",
            type: "pattern",
            eventPattern: '{"source":["app.orders"]}',
            scheduleExpression: "",
            enabled: true,
          },
          undefined,
        ],
      ]);
      expect(result.structuredContent).toMatchObject({
        rule: "audit",
        created: true,
        consoleUrl: "/eventbridge/rules/orders/audit",
      });
    });

    it("creates a schedule rule on the default bus", async () => {
      reset("schedule");
      await run(
        "eventbridge_put_rule",
        { rule: "tick", scheduleExpression: "rate(5 minutes)", enabled: false },
        put("schedule", missing),
      );

      expect((sent("schedule")[0] as unknown[])[0]).toMatchObject({
        type: "schedule",
        scheduleExpression: "rate(5 minutes)",
        enabled: false,
      });
    });

    it("needs a pattern or an expression to create, and refuses both", async () => {
      await failsWith(
        run("eventbridge_put_rule", { rule: "x", description: "d" }, put("none", missing)),
        "Send eventPattern or scheduleExpression.",
      );
      await failsWith(
        run(
          "eventbridge_put_rule",
          { rule: "x", eventPattern: {}, scheduleExpression: "rate(1 minute)" },
          put("both", missing),
        ),
        "Send eventPattern or scheduleExpression, not both.",
      );
    });

    it("edits only the description, keeping the pattern and the role", async () => {
      reset("edit");
      const existing = { ...AUDIT_RULE, roleArn: "arn:role" };
      const result = await run(
        "eventbridge_put_rule",
        { rule: "audit", description: "New" },
        put("edit", { getRule: async () => existing }),
      );

      expect(sent("edit")).toEqual([
        [
          {
            bus: "default",
            name: "audit",
            description: "New",
            type: "pattern",
            eventPattern: '{"source":["app.orders"]}',
            scheduleExpression: "",
            enabled: true,
          },
          existing,
        ],
      ]);
      expect(result.structuredContent).toMatchObject({ created: false });
    });

    it("keeps the schedule type of an existing rule", async () => {
      reset("keep");
      await run(
        "eventbridge_put_rule",
        { rule: "tick", enabled: true },
        put("keep", { getRule: async () => TICK_RULE }),
      );

      expect((sent("keep")[0] as unknown[])[0]).toMatchObject({
        type: "schedule",
        scheduleExpression: "rate(5 minutes)",
        enabled: true,
      });
    });

    it("rethrows errors other than not found", async () => {
      await failsWith(
        run(
          "eventbridge_put_rule",
          { rule: "x", eventPattern: {} },
          put("boom", { getRule: async () => Promise.reject(new Error("boom")) }),
        ),
        "boom",
      );
    });

    it("refuses a schedule rule on another bus with the form's message", async () => {
      await failsWith(
        run(
          "eventbridge_put_rule",
          { bus: "orders", rule: "x", scheduleExpression: "rate(1 minute)" },
          put("other", missing),
        ),
        "Schedule rules only run on the default bus.",
      );
    });
  });

  it("enables or disables and deletes rules one by one", async () => {
    reset("setRulesEnabled", "deleteRules");
    const bulk = (name: string) => async (rules: unknown, enabled?: boolean) => {
      record(name, [rules, enabled]);
      return { count: 1, failures: ["b: nope"] };
    };
    const fake = { setRulesEnabled: bulk("setRulesEnabled"), deleteRules: bulk("deleteRules") };

    const state = await run(
      "eventbridge_set_rule_state",
      { bus: "orders", rules: ["a", "b"], enabled: false },
      services(fake),
    );
    const removed = await run("eventbridge_delete_rule", { rules: ["a", "b"] }, services(fake));
    const rules = (bus: string) => [
      { bus, name: "a" },
      { bus, name: "b" },
    ];

    expect(sent("setRulesEnabled")).toEqual([[rules("orders"), false]]);
    expect(sent("deleteRules")).toEqual([[rules("default"), undefined]]);
    expect(state.structuredContent).toMatchObject({ count: 1, failures: ["b: nope"] });
    expect(removed.isError).toBe(true);
  });

  describe("add_target", () => {
    const addedArgs = (name: string) => z.array(z.array(z.unknown())).parse(sent(name));
    const add = (name: string, overrides: object = {}) =>
      services({
        addTarget: async (...args: unknown[]) => {
          record(name, args);
        },
        listBuses: async () => [{ name: "orders", arn: BUS_ARN }],
        listTargets: async () => [],
        ...overrides,
      });

    it("adds an SQS target by ARN", async () => {
      reset("sqs");
      const result = await run(
        "eventbridge_add_target",
        { rule: "audit", kind: "sqs", target: "arn:aws:sqs:us-east-1:000000000000:q" },
        add("sqs"),
      );

      expect(sent("sqs")).toEqual([
        [
          "default",
          "audit",
          {
            arn: "arn:aws:sqs:us-east-1:000000000000:q",
            id: "sqs-q",
            messageGroupId: undefined,
            ecs: undefined,
            inputTransformer: undefined,
            deadLetterArn: undefined,
            retryAttempts: 185,
          },
          undefined,
        ],
      ]);
      expect(result.structuredContent).toMatchObject({
        id: "sqs-q",
        consoleUrl: "/eventbridge/rules/default/audit",
      });
    });

    it("needs a message group ID for a FIFO queue, compared on the ARN", async () => {
      await failsWith(
        run("eventbridge_add_target", { rule: "a", kind: "sqs", target: QUEUE_ARN }, add("fifo")),
        "messageGroupId: Enter a message group ID.",
      );

      reset("fifo");
      await run(
        "eventbridge_add_target",
        { rule: "a", kind: "sqs", target: QUEUE_ARN, messageGroupId: "g1" },
        add("fifo"),
      );
      expect(addedArgs("fifo")[0].slice(0, 3)).toMatchObject([
        "default",
        "a",
        { arn: QUEUE_ARN, messageGroupId: "g1" },
      ]);
    });

    it("refuses a message group ID on a standard queue and a target the rule already has", async () => {
      const target = "arn:aws:sqs:us-east-1:000000000000:q";
      reset("refused");
      await failsWith(
        run(
          "eventbridge_add_target",
          { rule: "a", kind: "sqs", target, messageGroupId: "g1" },
          add("refused"),
        ),
        "messageGroupId",
      );
      const result = await run(
        "eventbridge_add_target",
        { rule: "a", kind: "sqs", target },
        add("refused", { listTargets: async () => [{ Id: "mine", Arn: target }] }),
      );

      expect(result.content[0].text).toContain("already sends to this target, as mine.");
      expect(sent("refused")).toEqual([]);
    });

    it("gives a second target its own id when the names are cut to the same one", async () => {
      const target = `arn:aws:sqs:us-east-1:000000000000:${"a".repeat(70)}-new`;
      reset("long");
      const result = await run(
        "eventbridge_add_target",
        { rule: "a", kind: "sqs", target },
        add("long", {
          listTargets: async () => [
            { Id: `sqs-${"a".repeat(60)}`, Arn: target.replace("-new", "-old") },
          ],
        }),
      );

      expect(result.structuredContent?.id).toBe(`sqs-${"a".repeat(58)}-2`);
    });

    it("refuses a task definition that isn't there", async () => {
      reset("task");
      const ecsTarget = {
        target: "arn:aws:ecs:us-east-1:000000000000:cluster/dev",
        taskFamily: "nope",
        taskRevision: 9,
      };
      await failsWith(
        run("eventbridge_add_target", { rule: "a", kind: "ecs", ...ecsTarget }, add("task")),
        "Task definition nope:9 not found.",
      );
      expect(sent("task")).toEqual([]);
    });

    it("resolves an event bus name to its ARN", async () => {
      reset("bus");
      await run(
        "eventbridge_add_target",
        { bus: "default", rule: "a", kind: "eventbus", target: "orders" },
        add("bus"),
      );

      expect(addedArgs("bus")[0].slice(0, 3)).toMatchObject([
        "default",
        "a",
        { arn: BUS_ARN, id: "eventbus-orders" },
      ]);
    });

    it("fills the default subnet and security group for an ECS target", async () => {
      reset("ecs");
      const result = await run(
        "eventbridge_add_target",
        {
          rule: "a",
          kind: "ecs",
          target: "arn:aws:ecs:us-east-1:000000000000:cluster/dev",
          taskFamily: "worker",
          taskRevision: 3,
        },
        add("ecs"),
      );

      expect(addedArgs("ecs")[0].slice(0, 3)).toMatchObject([
        "default",
        "a",
        {
          ecs: {
            taskDefinitionArn: TASK_ARN,
            subnets: ["subnet-default"],
            securityGroups: ["sg-default"],
          },
        },
      ]);
      expect(result.structuredContent).toMatchObject({ id: "ecs-dev-worker" });
    });

    it("keeps the subnets the agent sends", async () => {
      reset("own");
      await run(
        "eventbridge_add_target",
        {
          rule: "a",
          kind: "ecs",
          target: "arn:aws:ecs:us-east-1:000000000000:cluster/dev",
          taskFamily: "worker",
          taskRevision: "3",
          subnets: ["subnet-own"],
        },
        add("own"),
      );

      expect(addedArgs("own")[0].slice(0, 3)).toMatchObject([
        "default",
        "a",
        { ecs: { subnets: ["subnet-own"], securityGroups: [] } },
      ]);
    });

    describe("added again", () => {
      const ECS = {
        rule: "a",
        kind: "ecs",
        target: "arn:aws:ecs:us-east-1:000000000000:cluster/dev",
        taskFamily: "worker",
        taskRevision: "3",
      };
      const existing = (name: string) => add(name, { listTargets: fakeEventBridge().listTargets });

      it("keeps the ECS network when it isn't sent", async () => {
        reset("network");
        await run("eventbridge_add_target", { ...ECS, retryAttempts: 1 }, existing("network"));

        expect(addedArgs("network")[0][2]).toMatchObject({
          ecs: { subnets: ["subnet-1"], securityGroups: ["sg-1"] },
          retryAttempts: 1,
        });
      });

      it("keeps a constant input, and drops it for the matched event", async () => {
        reset("constant");
        await run("eventbridge_add_target", ECS, existing("constant"));
        await run("eventbridge_add_target", { ...ECS, inputTemplate: "" }, existing("constant"));

        const [kept, matched] = addedArgs("constant");
        expect(kept[2]).toMatchObject({ input: '"plain text"' });
        expect(matched[2]).toMatchObject({ input: undefined, inputTransformer: undefined });
      });

      it("keeps the security groups when only subnets are sent", async () => {
        reset("subnets");
        await run("eventbridge_add_target", { ...ECS, subnets: ["subnet-2"] }, existing("subnets"));

        expect(addedArgs("subnets")[0][2]).toMatchObject({
          ecs: { subnets: ["subnet-2"], securityGroups: ["sg-1"] },
        });
      });

      it("keeps the message group ID of a FIFO queue", async () => {
        const current = {
          Id: "sqs-audit.fifo",
          Arn: QUEUE_ARN,
          SqsParameters: { MessageGroupId: "g" },
        };
        reset("group");
        await run(
          "eventbridge_add_target",
          { rule: "a", kind: "sqs", target: QUEUE_ARN, retryAttempts: 1 },
          add("group", { listTargets: async () => [current] }),
        );

        expect(addedArgs("group")[0][2]).toMatchObject({ id: current.Id, messageGroupId: "g" });
      });
    });

    const LAMBDA = { rule: "a", kind: "lambda", target: "fn" };

    it("sends a transformer, a dead-letter queue by name and retry attempts", async () => {
      reset("delivery");
      await run(
        "eventbridge_add_target",
        {
          ...LAMBDA,
          inputPathsMap: { id: "$.id" },
          inputTemplate: '{"order": <id>}',
          deadLetterQueue: "dlq",
          retryAttempts: 0,
        },
        add("delivery"),
      );

      expect(addedArgs("delivery")[0][2]).toMatchObject({
        inputTransformer: { InputPathsMap: { id: "$.id" }, InputTemplate: '{"order": <id>}' },
        deadLetterArn: STANDARD_QUEUE_ARN,
        retryAttempts: 0,
      });
    });

    it("keeps what isn't sent when the same resource is added again, and clears it with empty text", async () => {
      const current = {
        Id: "lambda-fn",
        Arn: "arn:aws:lambda:us-east-1:000000000000:function:fn",
        InputTransformer: { InputPathsMap: { id: "$.id" }, InputTemplate: "<id>" },
        DeadLetterConfig: { Arn: STANDARD_QUEUE_ARN },
        RetryPolicy: { MaximumRetryAttempts: 2 },
      };
      const again = add("again", { listTargets: async () => [current] });
      reset("again");
      await run("eventbridge_add_target", LAMBDA, again);
      await run(
        "eventbridge_add_target",
        { ...LAMBDA, inputTemplate: "", deadLetterQueue: "" },
        again,
      );

      const [kept, cleared] = addedArgs("again");
      expect(kept.slice(2)).toEqual([
        expect.objectContaining({
          id: "lambda-fn",
          inputTransformer: { InputPathsMap: { id: "$.id" }, InputTemplate: "<id>" },
          deadLetterArn: STANDARD_QUEUE_ARN,
          retryAttempts: 2,
        }),
        current,
      ]);
      expect(cleared[2]).toMatchObject({
        inputTransformer: undefined,
        deadLetterArn: undefined,
        retryAttempts: 2,
      });
    });

    it("refuses paths without a template and a FIFO dead-letter queue", async () => {
      reset("refusedDelivery");
      await failsWith(
        run(
          "eventbridge_add_target",
          { ...LAMBDA, inputPathsMap: { id: "$.id" } },
          add("refusedDelivery"),
        ),
        "Send inputTemplate with inputPathsMap.",
      );
      await failsWith(
        run(
          "eventbridge_add_target",
          { ...LAMBDA, deadLetterQueue: QUEUE_ARN },
          add("refusedDelivery"),
        ),
        "deadLetterQueue: A dead-letter queue must be a standard queue, not FIFO.",
      );
      expect(sent("refusedDelivery")).toEqual([]);
    });
  });

  it("removes targets by id", async () => {
    reset("removeTargets");
    const result = await run(
      "eventbridge_remove_target",
      { bus: "orders", rule: "audit", ids: ["nope", "sqs-audit", "bare"] },
      services({
        removeTargets: async (...args: unknown[]) => {
          record("removeTargets", args);
          return { FailedEntries: [{ TargetId: "bare", ErrorMessage: "gone" }] };
        },
      }),
    );

    expect(sent("removeTargets")).toEqual([["orders", "audit", ["sqs-audit", "bare"]]]);
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      count: 1,
      failures: ["nope: Target nope not found on rule audit.", "bare: gone"],
    });
  });
});

describe("EventBridge schedule tools", () => {
  const sent = (name: string) => (calls[name] ??= []);
  const reset = (...names: string[]) => names.forEach((name) => (calls[name] = []));
  const LAMBDA_ARN = "arn:aws:lambda:us-east-1:000000000000:function:fn";
  const CLUSTER_ARN = "arn:aws:ecs:us-east-1:000000000000:cluster/dev";
  const OTHER_ARN = "arn:aws:kinesis:us-east-1:000000000000:stream/s";
  const missing = { getSchedule: async () => Promise.reject(notFound()) };
  const saving = (name: string, overrides: object = {}) =>
    services({
      saveSchedule: async (...args: unknown[]) => {
        record(name, args);
      },
      ...overrides,
    });
  const create = { schedule: "nightly", targetKind: "lambda", target: LAMBDA_ARN };

  it("creates a schedule group", async () => {
    reset("createScheduleGroup");
    const result = await run(
      "eventbridge_create_schedule_group",
      { group: "jobs" },
      services({
        createScheduleGroup: async (name: string) => {
          record("createScheduleGroup", name);
        },
      }),
    );

    expect(sent("createScheduleGroup")).toEqual(["jobs"]);
    expect(result.structuredContent).toMatchObject({ group: "jobs" });
    expect(tool("eventbridge_delete_schedule_group").description).toContain("schedules in it");
  });

  it("deletes a schedule group", async () => {
    reset("deleteScheduleGroup");
    const result = await run(
      "eventbridge_delete_schedule_group",
      { group: "jobs" },
      services({
        deleteScheduleGroup: async (name: string) => {
          record("deleteScheduleGroup", name);
        },
      }),
    );

    expect(sent("deleteScheduleGroup")).toEqual(["jobs"]);
    expect(result.structuredContent).toMatchObject({ group: "jobs" });
  });

  it("describes the schedule fields", () => {
    const { description, inputSchema } = tool("eventbridge_put_schedule");
    const { properties } = z.toJSONSchema(inputSchema, { io: "input" }) as {
      properties: Record<string, { description?: string }>;
    };
    const field = (name: string) => properties[name].description;

    expect(description).toContain(agentText(AT_DESCRIPTION));
    expect(description).toContain(FLEXIBLE_DESCRIPTION);
    expect(field("atTime")).toContain("2026-12-31T09:00:00");
    expect(field("atTime")).toContain(agentText(AT_DESCRIPTION));
    expect(field("cron")).toContain(CRON_DESCRIPTION);
    expect(field("input")).toContain(INPUT_DESCRIPTION);
    expect(field("flexMode")).toContain(FLEXIBLE_DESCRIPTION);
    expect(field("deleteAfter")).toContain("Default true");
    expect(description).toContain("deleteAfter");
  });

  describe("put_schedule", () => {
    it("creates a rate schedule with the form defaults and numbers as text", async () => {
      reset("create");
      const result = await run(
        "eventbridge_put_schedule",
        { ...create, rateValue: 5, rateUnit: "hours", input: { id: 1 } },
        saving("create", missing),
      );
      const [input, editing] = sent("create")[0] as [Record<string, any>, boolean];

      expect(editing).toBe(false);
      expect(input).toMatchObject({
        Name: "nightly",
        GroupName: "default",
        ScheduleExpression: "rate(5 hours)",
        State: "ENABLED",
        FlexibleTimeWindow: { Mode: "OFF" },
        Target: { Arn: LAMBDA_ARN, Input: '{"id":1}' },
      });
      expect(result.structuredContent).toMatchObject({
        schedule: "nightly",
        created: true,
        consoleUrl: "/eventbridge/schedules/default/nightly",
      });
    });

    it("builds an at and a cron expression", async () => {
      reset("kinds");
      await run(
        "eventbridge_put_schedule",
        { ...create, atTime: "2030-01-31T09:00:00", timezone: "Asia/Tokyo" },
        saving("kinds", missing),
      );
      await run(
        "eventbridge_put_schedule",
        { ...create, cron: "cron(0 9 ? * MON-FRI *)" },
        saving("kinds", missing),
      );
      const [at, cron] = sent("kinds").map((call) => (call as [Record<string, any>])[0]);

      expect(at).toMatchObject({
        ScheduleExpression: "at(2030-01-31T09:00:00)",
        ScheduleExpressionTimezone: "Asia/Tokyo",
        ActionAfterCompletion: "DELETE",
      });
      expect(cron.ScheduleExpression).toBe("cron(0 9 ? * MON-FRI *)");
    });

    it("reports that a one-time schedule deletes itself when deleteAfter is not sent", async () => {
      reset("atDefault");
      const result = await run(
        "eventbridge_put_schedule",
        { ...create, atTime: "2030-01-31T09:00:00" },
        saving("atDefault", missing),
      );

      expect(result.structuredContent).toMatchObject({ schedule: "nightly", deleteAfter: true });
    });

    it("sends a flexible window with minutes as a number or text", async () => {
      reset("flex");
      await run(
        "eventbridge_put_schedule",
        { ...create, rateValue: 1, flexMode: "FLEXIBLE", flexMinutes: 15 },
        saving("flex", missing),
      );

      expect(sent("flex")[0]).toMatchObject([
        { FlexibleTimeWindow: { Mode: "FLEXIBLE", MaximumWindowInMinutes: 15 } },
        false,
      ]);
    });

    it("refuses two kinds and a create without a schedule", async () => {
      await failsWith(
        run(
          "eventbridge_put_schedule",
          { ...create, atTime: "2030-01-31T09:00:00", cron: "0 9 * * ? *" },
          saving("x", missing),
        ),
        "Send one of atTime, rateValue, cron.",
      );
      await failsWith(
        run(
          "eventbridge_put_schedule",
          { ...create, rateValue: 1, cron: "a" },
          saving("x", missing),
        ),
        "Send one of atTime, rateValue, cron.",
      );
      await failsWith(
        run("eventbridge_put_schedule", create, saving("x", missing)),
        "Send atTime, rateValue or cron.",
      );
    });

    it("does not take a rate unit alone as a schedule on create", async () => {
      await failsWith(
        run("eventbridge_put_schedule", { ...create, rateUnit: "hours" }, saving("x", missing)),
        "Send atTime, rateValue or cron.",
      );
    });

    it("asks for a target when the target kind changes, not when it stays", async () => {
      reset("kind");
      const existing = { getSchedule: async () => SCHEDULE };

      await failsWith(
        run(
          "eventbridge_put_schedule",
          { schedule: "cleanup", targetKind: "sqs" },
          saving("kind", existing),
        ),
        "Enter target.",
      );
      await run(
        "eventbridge_put_schedule",
        { schedule: "cleanup", targetKind: "ecs" },
        saving("kind", existing),
      );

      expect(sent("kind")).toHaveLength(1);
    });

    it("edits only the rate unit and keeps the existing value", async () => {
      reset("unit");
      await run(
        "eventbridge_put_schedule",
        { schedule: "cleanup", rateUnit: "hours" },
        saving("unit", { getSchedule: async () => SCHEDULE }),
      );

      expect(sent("unit")[0]).toMatchObject([{ ScheduleExpression: "rate(5 hours)" }, true]);
    });

    it("needs a target and a target kind on create", async () => {
      await failsWith(
        run("eventbridge_put_schedule", { schedule: "a", rateValue: 1 }, saving("x", missing)),
        "Enter target.",
      );
      await failsWith(
        run(
          "eventbridge_put_schedule",
          { schedule: "a", rateValue: 1, target: LAMBDA_ARN },
          saving("x", missing),
        ),
        "Enter targetKind.",
      );
    });

    it("resolves a queue name and asks a FIFO queue for a message group ID", async () => {
      reset("fifo");
      const fifo = saving("fifo", missing);
      const withQueue = {
        ...fifo,
        sqs: { ...fifo.sqs, getQueue: async () => ({ arn: QUEUE_ARN }) },
      };
      const sqs = { schedule: "a", rateValue: 1, targetKind: "sqs", target: "audit.fifo" };

      await failsWith(
        run("eventbridge_put_schedule", sqs, withQueue),
        "messageGroupId: Enter a message group ID.",
      );
      await run("eventbridge_put_schedule", { ...sqs, messageGroupId: "g" }, withQueue);
      expect(sent("fifo")[0]).toMatchObject([
        { Target: { Arn: QUEUE_ARN, SqsParameters: { MessageGroupId: "g" } } },
        false,
      ]);
    });

    it("asks an event bus target for a source with the schema's message", async () => {
      await failsWith(
        run(
          "eventbridge_put_schedule",
          { schedule: "a", rateValue: 1, targetKind: "eventbus", target: BUS_ARN },
          saving("x", missing),
        ),
        "Enter a source.",
      );
    });

    it("fills the default network for an ECS target and accepts a revision number", async () => {
      reset("ecs");
      await run(
        "eventbridge_put_schedule",
        {
          schedule: "a",
          rateValue: 1,
          targetKind: "ecs",
          target: CLUSTER_ARN,
          taskFamily: "worker",
          taskRevision: 3,
        },
        saving("ecs", missing),
      );

      expect(sent("ecs")[0]).toMatchObject([
        {
          Target: {
            Arn: CLUSTER_ARN,
            EcsParameters: {
              TaskDefinitionArn: TASK_ARN,
              NetworkConfiguration: {
                awsvpcConfiguration: {
                  Subnets: ["subnet-default"],
                  SecurityGroups: ["sg-default"],
                },
              },
            },
          },
        },
        false,
      ]);
    });

    it("edits what is sent, keeps the old kind and the unsent parts", async () => {
      reset("edit");
      const result = await run(
        "eventbridge_put_schedule",
        { schedule: "cleanup", description: "Weekly" },
        saving("edit", { getSchedule: async () => ({ ...SCHEDULE, StartDate: new Date(0) }) }),
      );
      const [input, editing] = sent("edit")[0] as [Record<string, any>, boolean];

      expect(editing).toBe(true);
      expect(input).toMatchObject({
        Description: "Weekly",
        ScheduleExpression: "rate(5 minutes)",
        StartDate: new Date(0),
        Target: { Arn: SCHEDULE.Target.Arn, Input: '{"a":1}' },
      });
      expect(result.structuredContent).toMatchObject({ created: false });
    });

    it("switches the kind of an existing schedule", async () => {
      reset("switch");
      await run(
        "eventbridge_put_schedule",
        { schedule: "cleanup", cron: "0 9 * * ? *" },
        saving("switch", { getSchedule: async () => SCHEDULE }),
      );

      expect(sent("switch")[0]).toMatchObject([{ ScheduleExpression: "cron(0 9 * * ? *)" }, true]);
    });

    it("keeps a target of another type and refuses to change it", async () => {
      const locked = { getSchedule: async () => ({ ...SCHEDULE, Target: { Arn: OTHER_ARN } }) };
      reset("locked");

      await run(
        "eventbridge_put_schedule",
        { schedule: "cleanup", description: "x" },
        saving("locked", locked),
      );
      expect(sent("locked")[0]).toMatchObject([{ Target: { Arn: OTHER_ARN } }, true]);

      await failsWith(
        run(
          "eventbridge_put_schedule",
          { schedule: "cleanup", targetKind: "lambda", target: LAMBDA_ARN },
          saving("locked", locked),
        ),
        LOCKED_TARGET_NOTE,
      );
      await failsWith(
        run(
          "eventbridge_put_schedule",
          { schedule: "cleanup", target: LAMBDA_ARN },
          saving("x", locked),
        ),
        LOCKED_TARGET_NOTE,
      );
      await failsWith(
        run(
          "eventbridge_put_schedule",
          { schedule: "cleanup", targetKind: "sqs" },
          saving("x", locked),
        ),
        LOCKED_TARGET_NOTE,
      );
    });

    it("rethrows a lookup error that is not a missing schedule", async () => {
      await failsWith(
        run(
          "eventbridge_put_schedule",
          { ...create, rateValue: 1 },
          saving("x", { getSchedule: async () => Promise.reject(new Error("boom")) }),
        ),
        "boom",
      );
    });
  });

  it("enables and deletes schedules of one group", async () => {
    reset("setSchedulesEnabled", "deleteSchedules");
    const keys = [
      { group: "jobs", name: "a" },
      { group: "jobs", name: "b" },
    ];
    const state = await run(
      "eventbridge_set_schedule_state",
      { group: "jobs", schedules: ["a", "b"], enabled: false },
      services({
        setSchedulesEnabled: async (...args: unknown[]) => {
          record("setSchedulesEnabled", args);
          return { count: 1, failures: ["b: nope"] };
        },
      }),
    );
    const removed = await run(
      "eventbridge_delete_schedule",
      { group: "jobs", schedules: ["a", "b"] },
      services({
        deleteSchedules: async (...args: unknown[]) => {
          record("deleteSchedules", args);
          return { count: 2, failures: [] };
        },
      }),
    );

    expect(sent("setSchedulesEnabled")).toEqual([[keys, false]]);
    expect(sent("deleteSchedules")).toEqual([[keys]]);
    expect(state.structuredContent).toMatchObject({ count: 1, failures: ["b: nope"] });
    expect(state.isError).toBe(true);
    expect(removed.structuredContent).toMatchObject({
      count: 2,
      consoleUrl: "/eventbridge/schedules?group=jobs",
    });
  });
});
