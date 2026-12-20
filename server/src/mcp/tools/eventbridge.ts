import { z } from "zod";
import {
  ADD_TARGET_DEFAULTS,
  ADDABLE_TARGET_KINDS,
  addTargetSchema,
  AT_DESCRIPTION,
  createBusSchema,
  createGroupSchema,
  CRON_DESCRIPTION,
  DEFAULT_BUS_NAME,
  DEFAULT_EVENT_DETAIL,
  DEFAULT_SCHEDULE_GROUP,
  DELIVERY_HINT,
  editableTargetKind,
  EVENTBRIDGE_SERVICE_ID,
  eventbridgeRoutes,
  FLEXIBLE_DESCRIPTION,
  FLEXIBLE_MODES,
  INPUT_DESCRIPTION,
  LOCKED_TARGET_NOTE,
  MAX_TARGET_ID_LENGTH,
  parseExpression,
  PATTERN_LIMITS,
  patternError,
  RATE_UNITS,
  RETRY_ATTEMPTS,
  type Rule,
  RULE_STATES,
  ruleFormValues,
  ruleSchema,
  ruleType,
  type Schedule,
  SCHEDULE_DESCRIPTION,
  SCHEDULE_STATES,
  scheduleFormValues,
  type ScheduleKind,
  type ScheduleRow,
  scheduleSchema,
  SEND_EVENT_DEFAULTS,
  sendEventsSchema,
  targetFormOf,
  targetId,
  targetKindOfArn,
  toAddTargetInput,
  toSaveScheduleInput,
  usedPatternLimits,
  wrapSampleEvent,
} from "@localconsole/core/eventbridge";
import { taskDefinitionLabel, withDefaultNetwork } from "@localconsole/core/ecs";
import {
  jsonObjectError,
  numericText,
  staticFlociNoteText,
  undefinedWhenMissing,
} from "@localconsole/core/shared";
import { HEALTH_TIMEOUT_MS } from "../../constants.ts";
import { GET_METHOD, LIST_METHOD } from "../constants.ts";
import {
  jsonInput,
  nameOf,
  onlyWith,
  pageShape,
  parseForm,
  refuseUnused,
  required,
  requiredUnlessList,
  sentFields,
  withoutEmpty,
} from "../input.ts";
import { busNamed, toArn } from "../references.ts";
import { actOnFound, bulkResult, jsonOrText, ok, page } from "../result.ts";
import type { Services } from "../services.ts";
import { CREATES, defineTool, DESTROYS, READ_ONLY, UPDATES, type ToolGroup } from "../tool.ts";
import { agentText } from "../wording.ts";

const TARGET_INPUT = {
  arn: "target",
  targetArn: "target",
  groupId: "messageGroupId",
  inputPaths: "inputPathsMap",
  deadLetterArn: "deadLetterQueue",
};

const GROUPS_METHOD = "groups";
const PATTERN_OR_EXPRESSION_ONCE = "Send eventPattern or scheduleExpression, not both.";
const PATTERN_OR_EXPRESSION_NEEDED = "Send eventPattern or scheduleExpression.";
const SCHEDULE_ONCE = "Send one of atTime, rateValue, cron.";
const SCHEDULE_NEEDED = "Send atTime, rateValue or cron.";

interface EcsParametersLike {
  TaskDefinitionArn?: string;
  NetworkConfiguration?: {
    awsvpcConfiguration?: { Subnets?: string[]; SecurityGroups?: string[] };
  };
}

const fifoArnsOf = async ({ sqs }: Pick<Services, "sqs">) =>
  new Set((await sqs.listQueues()).filter((queue) => queue.fifo).map((queue) => queue.arn));

const ruleView = (row: Rule & { targets?: number }) =>
  withoutEmpty({
    rule: row.name,
    state: row.enabled ? RULE_STATES.enabled : RULE_STATES.disabled,
    type: ruleType(row),
    description: row.description,
    targets: row.targets,
  });

interface TargetLike {
  Arn?: string;
  Input?: string;
  InputTransformer?: { InputPathsMap?: Record<string, string>; InputTemplate?: string };
  DeadLetterConfig?: { Arn?: string };
  RetryPolicy?: { MaximumRetryAttempts?: number };
  SqsParameters?: { MessageGroupId?: string };
  EcsParameters?: EcsParametersLike;
}

const targetBody = (target: TargetLike) => {
  const ecs = target.EcsParameters;
  const network = ecs?.NetworkConfiguration?.awsvpcConfiguration;

  return {
    kind: targetKindOfArn(target.Arn ?? ""),
    arn: target.Arn,
    input: jsonOrText(target.Input),
    inputPathsMap: target.InputTransformer?.InputPathsMap,
    inputTemplate: target.InputTransformer?.InputTemplate,
    deadLetterQueue: target.DeadLetterConfig?.Arn,
    retryAttempts: target.RetryPolicy?.MaximumRetryAttempts,
    messageGroupId: target.SqsParameters?.MessageGroupId,
    ecs:
      ecs &&
      withoutEmpty({
        taskDefinition: ecs.TaskDefinitionArn && taskDefinitionLabel(ecs.TaskDefinitionArn),
        subnets: network?.Subnets,
        securityGroups: network?.SecurityGroups,
      }),
  };
};

const scheduleRowView = (row: ScheduleRow) => ({
  schedule: row.name,
  group: row.group,
  state: row.enabled ? SCHEDULE_STATES.enabled : SCHEDULE_STATES.disabled,
  target: { kind: targetKindOfArn(row.targetArn), arn: row.targetArn },
});

const scheduleView = (schedule: Schedule) =>
  withoutEmpty({
    schedule: schedule.Name,
    group: schedule.GroupName,
    description: schedule.Description,
    expression: schedule.ScheduleExpression,
    timezone: schedule.ScheduleExpressionTimezone,
    state: schedule.State,
    actionAfterCompletion: schedule.ActionAfterCompletion,
    target: withoutEmpty({
      ...targetBody(schedule.Target ?? {}),
      source: schedule.Target?.EventBridgeParameters?.Source,
      detailType: schedule.Target?.EventBridgeParameters?.DetailType,
    }),
    flexibleWindow: withoutEmpty({
      mode: schedule.FlexibleTimeWindow?.Mode,
      minutes: schedule.FlexibleTimeWindow?.MaximumWindowInMinutes,
    }),
    createdAt: schedule.CreationDate,
    modifiedAt: schedule.LastModificationDate,
  });

const names = (what: string) => z.array(nameOf(what)).min(1);

const bus = nameOf("bus")
  .default(DEFAULT_BUS_NAME)
  .describe(`Event bus name; default ${DEFAULT_BUS_NAME}.`);

const readBus = defineTool({
  name: "eventbridge_read_bus",
  description: "Lists the EventBridge event buses with their ARN. method list.",
  inputSchema: z.strictObject({ method: z.enum([LIST_METHOD]), ...pageShape }),
  annotations: READ_ONLY,
  handler: async ({ limit, nextToken }, { services, consoleUrl }) => {
    const { items, ...rest } = page(await services.eventbridge.listBuses(), limit, nextToken);

    return ok(
      { ...rest, items: items.map(({ name, arn }) => ({ bus: name, arn })) },
      consoleUrl(eventbridgeRoutes.buses),
    );
  },
});

const readRule = defineTool({
  name: "eventbridge_read_rule",
  description: `Reads the rules of an event bus. method list: rules with state, type (pattern or schedule) and target count; get: one rule with its pattern or schedule expression and its targets (id is what eventbridge_remove_target takes). ${staticFlociNoteText(PATTERN_LIMITS.anythingButWildcard)}`,
  inputSchema: z
    .strictObject({
      method: z.enum([LIST_METHOD, GET_METHOD]),
      bus,
      rule: z.string().trim().optional().describe("Required unless method is list."),
      ...pageShape,
    })
    .superRefine(requiredUnlessList("rule")),
  annotations: READ_ONLY,
  handler: async ({ method, bus: busName, rule, limit, nextToken }, { services, consoleUrl }) => {
    const { eventbridge } = services;
    if (method === LIST_METHOD) {
      const { items, ...rest } = page(await eventbridge.listRuleRows(busName), limit, nextToken);

      return ok(
        { ...rest, items: items.map(ruleView) },
        consoleUrl(eventbridgeRoutes.rules(busName)),
      );
    }

    const name = required(rule, "rule");
    const [found, targets] = await Promise.all([
      eventbridge.getRule(busName, name),
      eventbridge.listTargets(busName, name),
    ]);

    return ok(
      withoutEmpty({
        ...ruleView(found),
        arn: found.arn,
        eventPattern: jsonOrText(found.eventPattern),
        scheduleExpression: found.scheduleExpression,
        targets: targets.map((target) => withoutEmpty({ id: target.Id, ...targetBody(target) })),
      }),
      consoleUrl(eventbridgeRoutes.rule(busName, name)),
    );
  },
});

const checkScheduleName = (
  values: { method: string; schedule?: string },
  context: z.RefinementCtx,
) => {
  if (values.method === GET_METHOD && !values.schedule)
    context.addIssue({
      code: "custom",
      path: ["schedule"],
      message: `Enter schedule for method "${GET_METHOD}".`,
    });
};

const readSchedule = defineTool({
  name: "eventbridge_read_schedule",
  description:
    "Reads EventBridge Scheduler. method list: schedules with state and target (without group: every group); get: one schedule with its expression, time zone, target and flexible window (group default); groups: the schedule groups.",
  inputSchema: z
    .strictObject({
      method: z.enum([LIST_METHOD, GET_METHOD, GROUPS_METHOD]),
      group: nameOf("group")
        .optional()
        .describe(`Schedule group. get: default ${DEFAULT_SCHEDULE_GROUP}; list: every group.`),
      schedule: z.string().trim().optional().describe('Required for method "get".'),
      ...pageShape,
    })
    .superRefine(checkScheduleName),
  annotations: READ_ONLY,
  handler: async ({ method, group, schedule, limit, nextToken }, { services, consoleUrl }) => {
    const { eventbridge } = services;
    if (method === GROUPS_METHOD) {
      const { items, ...rest } = page(await eventbridge.listScheduleGroups(), limit, nextToken);

      return ok(
        { ...rest, items: items.map((name) => ({ group: name })) },
        consoleUrl(eventbridgeRoutes.schedules()),
      );
    }

    if (method === LIST_METHOD) {
      const { items, ...rest } = page(await eventbridge.listSchedules(group), limit, nextToken);

      return ok(
        { ...rest, items: items.map(scheduleRowView) },
        consoleUrl(eventbridgeRoutes.schedules(group)),
      );
    }

    const groupName = group ?? DEFAULT_SCHEDULE_GROUP;
    const name = required(schedule, "schedule");

    return ok(
      scheduleView(await eventbridge.getSchedule(groupName, name)),
      consoleUrl(eventbridgeRoutes.schedule(groupName, name)),
    );
  },
});

const testPattern = defineTool({
  name: "eventbridge_test_pattern",
  description: `Tests whether an event pattern matches a sample event; nothing is saved. The event needs only source, detail-type and detail: the rest is filled in. ${staticFlociNoteText(PATTERN_LIMITS.anythingButWildcard)}`,
  inputSchema: z.strictObject({
    pattern: jsonInput.describe('Event pattern, for example {"source":["app.orders"]}.'),
    event: jsonInput.describe(
      'Sample event, for example {"source":"app.orders","detail-type":"OrderCreated","detail":{}}.',
    ),
  }),
  annotations: READ_ONLY,
  handler: async ({ pattern, event }, { services }) => {
    const invalid =
      patternError(pattern) ?? jsonObjectError(event, "A sample event is a JSON object.");
    if (invalid) throw new Error(invalid);

    const [matched, version] = await Promise.all([
      services.eventbridge.testPattern({ pattern, event: wrapSampleEvent(event, services.region) }),
      services.floci
        .getInfo({ signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS) })
        .then((info) => info.version)
        .catch(() => undefined),
    ]);

    return ok(withoutEmpty({ matched, limits: usedPatternLimits(pattern, version) }));
  },
});

const createBus = defineTool({
  name: "eventbridge_create_bus",
  description: "Creates an EventBridge event bus.",
  inputSchema: z.strictObject({ bus: nameOf("bus").describe("Bus name.") }),
  annotations: CREATES,
  handler: async ({ bus: name }, { services, consoleUrl }) => {
    const { name: created } = parseForm(createBusSchema, { name }, { name: "bus" });
    const { EventBusArn } = await services.eventbridge.createBus(created);

    return ok({ bus: created, arn: EventBusArn }, consoleUrl(eventbridgeRoutes.buses));
  },
});

const deleteBus = defineTool({
  name: "eventbridge_delete_bus",
  description:
    "Deletes event buses together with every rule and target on them. The default bus stays.",
  inputSchema: z.strictObject({ buses: names("bus") }),
  annotations: DESTROYS,
  handler: async ({ buses }, { services, consoleUrl }) =>
    bulkResult(
      await actOnFound(buses, (ref) => busNamed(services, ref), services.eventbridge.deleteBuses),
      consoleUrl(eventbridgeRoutes.buses),
    ),
});

const putEvent = defineTool({
  name: "eventbridge_put_event",
  description: `Sends one event to an event bus (name or ARN). ${agentText(DELIVERY_HINT)}`,
  inputSchema: z.strictObject({
    bus: nameOf("bus").optional().describe(`Bus name or ARN; default ${SEND_EVENT_DEFAULTS.bus}.`),
    source: z.string().optional().describe(`Default ${SEND_EVENT_DEFAULTS.source}.`),
    detailType: z.string().describe("For example OrderCreated."),
    detail: jsonInput
      .optional()
      .describe(
        `Event detail, a JSON object such as {"orderId":"1"}; default ${JSON.stringify(JSON.parse(DEFAULT_EVENT_DETAIL))}.`,
      ),
  }),
  annotations: CREATES,
  handler: async (input, { services, consoleUrl }) => {
    const values = sendEventsSchema.parse({ ...SEND_EVENT_DEFAULTS, ...sentFields(input) });
    const { name } = await busNamed(services, values.bus);
    const eventId = await services.eventbridge.putEvent(values);

    return ok({ eventId }, consoleUrl(eventbridgeRoutes.rules(name)));
  },
});

const ruleTypeOf = (
  { eventPattern, scheduleExpression }: { eventPattern?: string; scheduleExpression?: string },
  existing?: Rule,
) => {
  if (eventPattern !== undefined && scheduleExpression !== undefined)
    throw new Error(PATTERN_OR_EXPRESSION_ONCE);
  if (eventPattern !== undefined) return "pattern";
  if (scheduleExpression !== undefined) return "schedule";
  if (!existing) throw new Error(PATTERN_OR_EXPRESSION_NEEDED);

  return ruleType(existing);
};

const putRule = defineTool({
  name: "eventbridge_put_rule",
  description: `Creates a rule, or edits it when it exists: fields not sent stay as they are. Send eventPattern for a pattern rule or scheduleExpression for a schedule rule (default bus only). ${staticFlociNoteText(PATTERN_LIMITS.anythingButWildcard)}`,
  inputSchema: z.strictObject({
    bus,
    rule: nameOf("rule").describe("Rule name."),
    description: z.string().optional(),
    eventPattern: jsonInput
      .optional()
      .describe('Event pattern, for example {"source":["app.orders"]}.'),
    scheduleExpression: z
      .string()
      .optional()
      .describe(`rate(5 minutes) or cron(0 9 * * ? *). ${SCHEDULE_DESCRIPTION}`),
    enabled: z.boolean().optional(),
  }),
  annotations: UPDATES,
  handler: async ({ bus: busValue, rule, ...changes }, { services, consoleUrl }) => {
    const { eventbridge } = services;
    const existing = await undefinedWhenMissing(() => eventbridge.getRule(busValue, rule));
    const sent = sentFields(changes);
    const values = parseForm(
      ruleSchema,
      {
        ...ruleFormValues(busValue, existing),
        ...sent,
        name: rule,
        type: ruleTypeOf(sent, existing),
      },
      { name: "rule", type: "bus" },
    );
    await eventbridge.putRule(values, existing);

    return ok({ rule, created: !existing }, consoleUrl(eventbridgeRoutes.rule(busValue, rule)));
  },
});

const setRuleState = defineTool({
  name: "eventbridge_set_rule_state",
  description: "Enables or disables rules of one bus.",
  inputSchema: z.strictObject({ bus, rules: names("rule"), enabled: z.boolean() }),
  annotations: UPDATES,
  handler: async ({ bus: busValue, rules, enabled }, { services, consoleUrl }) =>
    bulkResult(
      await services.eventbridge.setRulesEnabled(
        rules.map((name) => ({ bus: busValue, name })),
        enabled,
      ),
      consoleUrl(eventbridgeRoutes.rules(busValue)),
    ),
});

const deleteRule = defineTool({
  name: "eventbridge_delete_rule",
  description: "Deletes rules of one bus together with their targets.",
  inputSchema: z.strictObject({ bus, rules: names("rule") }),
  annotations: DESTROYS,
  handler: async ({ bus: busValue, rules }, { services, consoleUrl }) =>
    bulkResult(
      await services.eventbridge.deleteRules(rules.map((name) => ({ bus: busValue, name }))),
      consoleUrl(eventbridgeRoutes.rules(busValue)),
    ),
});

const targetKind = z.enum(ADDABLE_TARGET_KINDS);
const GROUP_ID_FIFO_ONLY = "messageGroupId is for a FIFO queue only.";
const FIELDS_OF_KIND = {
  messageGroupId: ["sqs"],
  taskFamily: ["ecs"],
  taskRevision: ["ecs"],
  subnets: ["ecs"],
  securityGroups: ["ecs"],
};

/** PutTargets replaces the target with the same id, and two long names can give the same one. */
function freeTargetId(
  { id, arn }: { id: string; arn: string },
  targets: Awaited<ReturnType<Services["eventbridge"]["listTargets"]>>,
) {
  const isTaken = (candidate: string) =>
    targets.some((target) => target.Id === candidate && target.Arn !== arn);

  let free = id;
  for (let copy = 2; isTaken(free); copy += 1) {
    const suffix = `-${copy}`;
    free = id.slice(0, MAX_TARGET_ID_LENGTH - suffix.length) + suffix;
  }
  return free;
}

/** Floci saves a target with a task definition that isn't there, then runs nothing. */
async function checkTaskDefinition(
  { ecs }: Services,
  { taskFamily, taskRevision }: { taskFamily: string; taskRevision: string },
) {
  if (!(await ecs.getTaskDefinition(taskFamily, Number(taskRevision))))
    throw new Error(`Task definition ${taskFamily}:${taskRevision} not found.`);
}

const PATHS_NEED_TEMPLATE = "Send inputTemplate with inputPathsMap.";

const addTarget = defineTool({
  name: "eventbridge_add_target",
  description:
    "Adds a target to a rule; adding the same resource again replaces the target this tool made for it, and fields not sent keep their value. A rule can't target its own bus. An ECS target needs taskFamily and taskRevision; without subnets and securityGroups it uses the default ones. inputTemplate (with inputPathsMap) sends a transformed event instead of the matched one. deadLetterQueue gets events that still fail after retryAttempts retries.",
  inputSchema: z
    .strictObject({
      bus,
      rule: nameOf("rule").describe("Rule name."),
      kind: targetKind,
      target: nameOf("target").describe(
        "Name or ARN of the function, queue, topic, bus, state machine or ECS cluster.",
      ),
      messageGroupId: z.string().optional().describe("Required for a FIFO queue."),
      taskFamily: z.string().optional(),
      taskRevision: numericText()
        .optional()
        .describe("ECS task definition revision, for example 3."),
      subnets: z.array(z.string()).default([]),
      securityGroups: z.array(z.string()).default([]),
      inputPathsMap: z
        .record(z.string(), z.string())
        .optional()
        .describe('Names and JSONPaths into the event, for example {"id":"$.detail.orderId"}.'),
      inputTemplate: z
        .string()
        .optional()
        .describe(
          'What the target gets, with <name> for each value of inputPathsMap, for example {"order": <id>}. "" sends the matched event again.',
        ),
      deadLetterQueue: z
        .string()
        .optional()
        .describe('Name or ARN of a standard SQS queue. "" removes it.'),
      retryAttempts: numericText()
        .optional()
        .describe(`${RETRY_ATTEMPTS.min} to ${RETRY_ATTEMPTS.max}; default ${RETRY_ATTEMPTS.max}.`),
    })
    .superRefine(onlyWith("kind", FIELDS_OF_KIND)),
  annotations: CREATES,
  handler: async (input, { services, consoleUrl }) => {
    const { eventbridge, ec2, region } = services;
    const {
      bus: busValue,
      rule,
      kind,
      target,
      messageGroupId,
      inputPathsMap,
      inputTemplate,
      deadLetterQueue,
      retryAttempts,
      ...rest
    } = input;
    const arn = await toArn(services, kind, target);
    const fifoArns = await fifoArnsOf(services);
    if (messageGroupId && !fifoArns.has(arn)) throw new Error(GROUP_ID_FIFO_ONLY);
    const targets = await eventbridge.listTargets(busValue, rule);
    const id = freeTargetId(
      { id: targetId(kind, arn, kind === "ecs" ? rest.taskFamily : undefined), arn },
      targets,
    );
    const current = targets.find((existing) => existing.Id === id);
    const values = parseForm(
      addTargetSchema(fifoArns),
      {
        ...ADD_TARGET_DEFAULTS,
        ...(current && targetFormOf(current, kind)),
        ...sentFields({
          inputMode:
            inputTemplate === undefined ? undefined : inputTemplate ? "transformer" : "matched",
          inputTemplate,
          inputPaths: inputPathsMap && JSON.stringify(inputPathsMap),
          deadLetterArn:
            deadLetterQueue === undefined
              ? undefined
              : deadLetterQueue && (await toArn(services, "sqs", deadLetterQueue)),
          retryAttempts,
        }),
        ...sentFields({ taskFamily: rest.taskFamily, taskRevision: rest.taskRevision }),
        ...(kind === "ecs"
          ? withDefaultNetwork(
              { subnets: rest.subnets, securityGroups: rest.securityGroups },
              (await ec2.listNetworkOptions()).defaults,
            )
          : {}),
        kind,
        arn,
        groupId: messageGroupId ?? "",
      },
      TARGET_INPUT,
    );
    if (inputPathsMap && values.inputMode !== "transformer") throw new Error(PATHS_NEED_TEMPLATE);
    if (kind === "ecs") await checkTaskDefinition(services, values);
    const added = { ...toAddTargetInput(values, { fifoArns, region }), id };
    const twin = targets.find(
      (other) => kind !== "ecs" && other.Arn === arn && other.Id !== added.id,
    );
    if (twin)
      throw new Error(
        `Rule ${rule} already sends to this target, as ${twin.Id}. A second one would deliver every event twice: remove it first with eventbridge_remove_target.`,
      );
    await eventbridge.addTarget(busValue, rule, added, current);

    return ok({ id: added.id }, consoleUrl(eventbridgeRoutes.rule(busValue, rule)));
  },
});

const removeTarget = defineTool({
  name: "eventbridge_remove_target",
  description:
    "Removes targets from a rule by id (the id of each target in eventbridge_read_rule get).",
  inputSchema: z.strictObject({
    bus,
    rule: nameOf("rule").describe("Rule name."),
    ids: names("id"),
  }),
  annotations: DESTROYS,
  handler: async ({ bus: busValue, rule, ids }, { services, consoleUrl }) => {
    const targets = await services.eventbridge.listTargets(busValue, rule);
    const find = async (id: string) => {
      if (!targets.some((target) => target.Id === id))
        throw new Error(`Target ${id} not found on rule ${rule}.`);
      return id;
    };
    const remove = async (found: string[]) => {
      if (!found.length) return { count: 0, failures: [] };
      const { FailedEntries = [] } = await services.eventbridge.removeTargets(
        busValue,
        rule,
        found,
      );

      return {
        count: found.length - FailedEntries.length,
        failures: FailedEntries.map(({ TargetId, ErrorMessage }) => `${TargetId}: ${ErrorMessage}`),
      };
    };

    return bulkResult(
      await actOnFound(ids, find, remove),
      consoleUrl(eventbridgeRoutes.rule(busValue, rule)),
    );
  },
});

const scheduleGroup = nameOf("group")
  .default(DEFAULT_SCHEDULE_GROUP)
  .describe(`Schedule group; default ${DEFAULT_SCHEDULE_GROUP}.`);

const createScheduleGroup = defineTool({
  name: "eventbridge_create_schedule_group",
  description: "Creates an EventBridge Scheduler schedule group.",
  inputSchema: z.strictObject({ group: nameOf("group").describe("Group name.") }),
  annotations: CREATES,
  handler: async ({ group }, { services, consoleUrl }) => {
    const { name } = parseForm(createGroupSchema, { name: group }, { name: "group" });
    await services.eventbridge.createScheduleGroup(name);

    return ok({ group: name }, consoleUrl(eventbridgeRoutes.schedules(name)));
  },
});

const deleteScheduleGroup = defineTool({
  name: "eventbridge_delete_schedule_group",
  description: `Deletes a schedule group together with all the schedules in it. The ${DEFAULT_SCHEDULE_GROUP} group stays.`,
  inputSchema: z.strictObject({ group: nameOf("group").describe("Group name.") }),
  annotations: DESTROYS,
  handler: async ({ group }, { services, consoleUrl }) => {
    await services.eventbridge.deleteScheduleGroup(group);

    return ok({ group }, consoleUrl(eventbridgeRoutes.schedules()));
  },
});

const FLEXIBLE_MODE = "FLEXIBLE";
const FIELDS_OF_SCHEDULE_KIND = {
  ...FIELDS_OF_KIND,
  source: ["eventbus"],
  detailType: ["eventbus"],
};

const scheduleKindOf = (
  { atTime, rateValue, rateUnit, cron }: Record<string, unknown>,
  existingKind?: ScheduleKind,
) => {
  const kinds: ScheduleKind[] = [];
  if (rateUnit !== undefined && rateValue === undefined && existingKind && existingKind !== "rate")
    throw new Error("Send rateValue with rateUnit.");
  if (atTime !== undefined) kinds.push("at");
  if (rateValue !== undefined || (rateUnit !== undefined && existingKind)) kinds.push("rate");
  if (cron !== undefined) kinds.push("cron");
  if (kinds.length > 1) throw new Error(SCHEDULE_ONCE);

  const [kind = existingKind] = kinds;
  if (!kind) throw new Error(SCHEDULE_NEEDED);

  return kind;
};

const putSchedule = defineTool({
  name: "eventbridge_put_schedule",
  description: `Creates a schedule, or edits it when it exists: fields not sent stay as they are. Send one of atTime (one-time), rateValue with rateUnit (recurring) or cron; a new schedule needs one, plus targetKind and target. A target of a kind targetKind doesn't list is kept as it is. A one-time schedule is deleted after it runs unless deleteAfter is false. ${agentText(AT_DESCRIPTION)} ${FLEXIBLE_DESCRIPTION}`,
  inputSchema: z
    .strictObject({
      group: scheduleGroup,
      schedule: nameOf("schedule").describe("Schedule name."),
      description: z.string().optional(),
      atTime: z
        .string()
        .optional()
        .describe(`One-time run, for example 2026-12-31T09:00:00. ${agentText(AT_DESCRIPTION)}`),
      rateValue: numericText()
        .optional()
        .describe("Recurring every this many rateUnit, for example 5."),
      rateUnit: z.enum(RATE_UNITS).optional().describe("Default minutes."),
      cron: z
        .string()
        .transform((text) => parseExpression(text).cron)
        .optional()
        .describe(CRON_DESCRIPTION),
      timezone: z.string().optional().describe("IANA time zone, for example Asia/Tokyo."),
      deleteAfter: z
        .boolean()
        .optional()
        .describe(
          "One-time only: delete the schedule after it runs. Default true, unlike AWS; send false to read it after it ran.",
        ),
      flexMode: z.enum(FLEXIBLE_MODES).optional().describe(FLEXIBLE_DESCRIPTION),
      flexMinutes: numericText().optional().describe("Flexible window in minutes, 1 to 1440."),
      targetKind: z.enum(ADDABLE_TARGET_KINDS).optional(),
      target: z
        .string()
        .trim()
        .min(1, "Enter a target.")
        .optional()
        .describe(
          "Name or ARN of the function, queue, topic, bus, state machine or ECS cluster, as targetKind says.",
        ),
      messageGroupId: z.string().optional().describe("Required for a FIFO queue."),
      source: z.string().optional().describe("Event bus target: event source."),
      detailType: z.string().optional().describe("Event bus target: detail type."),
      input: jsonInput.optional().describe(INPUT_DESCRIPTION),
      enabled: z.boolean().optional(),
      taskFamily: z.string().optional(),
      taskRevision: numericText()
        .optional()
        .describe("ECS task definition revision, for example 3."),
      subnets: z.array(z.string()).optional(),
      securityGroups: z.array(z.string()).optional(),
    })
    .superRefine(onlyWith("flexMode", { flexMinutes: [FLEXIBLE_MODE] })),
  annotations: UPDATES,
  handler: async (input, { services, consoleUrl }) => {
    const { eventbridge, ec2, region } = services;
    const { group, schedule, targetKind, target, messageGroupId, ...changes } = input;
    const existing = await undefinedWhenMissing(() => eventbridge.getSchedule(group, schedule));
    const base = scheduleFormValues(group, existing);
    const sent = {
      ...sentFields(changes),
      ...(changes.flexMinutes !== undefined && { flexMode: FLEXIBLE_MODE }),
    };
    const kind = scheduleKindOf(sent, existing && base.kind);
    if (sent.deleteAfter && kind !== "at")
      throw new Error("deleteAfter is for a one-time schedule: send atTime.");
    const existingKind = editableTargetKind(existing?.Target);
    if (existing && !existingKind && (targetKind || target !== undefined))
      throw new Error(LOCKED_TARGET_NOTE);
    if (!existing || (targetKind && targetKind !== existingKind)) required(target, "target");

    const resolvedKind = targetKind ?? existingKind;
    const targetArn =
      target === undefined
        ? undefined
        : await toArn(services, required(resolvedKind, "targetKind"), target);
    const fifoArns = await fifoArnsOf(services);
    refuseUnused("targetKind", FIELDS_OF_SCHEDULE_KIND, {
      ...sent,
      messageGroupId,
      targetKind: resolvedKind,
    });
    if (messageGroupId && !fifoArns.has(targetArn ?? base.targetArn))
      throw new Error(GROUP_ID_FIFO_ONLY);
    const merged = {
      ...base,
      ...sent,
      ...sentFields({ targetKind: resolvedKind, targetArn, groupId: messageGroupId }),
      name: schedule,
      kind,
    };
    const values = parseForm(
      scheduleSchema(fifoArns),
      merged.targetKind === "ecs"
        ? withDefaultNetwork(
            { subnets: [], securityGroups: [], ...merged },
            (await ec2.listNetworkOptions()).defaults,
          )
        : merged,
      { ...TARGET_INPUT, name: "schedule" },
    );
    if (sent.taskFamily !== undefined || sent.taskRevision !== undefined)
      await checkTaskDefinition(services, values);
    await eventbridge.saveSchedule(
      toSaveScheduleInput(values, existing, { fifoArns, region }),
      Boolean(existing),
    );

    return ok(
      {
        schedule,
        created: !existing,
        ...(values.kind === "at" && { deleteAfter: values.deleteAfter }),
      },
      consoleUrl(eventbridgeRoutes.schedule(group, schedule)),
    );
  },
});

const setScheduleState = defineTool({
  name: "eventbridge_set_schedule_state",
  description: "Enables or disables schedules of one group.",
  inputSchema: z.strictObject({
    group: scheduleGroup,
    schedules: names("schedule"),
    enabled: z.boolean(),
  }),
  annotations: UPDATES,
  handler: async ({ group, schedules, enabled }, { services, consoleUrl }) =>
    bulkResult(
      await services.eventbridge.setSchedulesEnabled(
        schedules.map((name) => ({ group, name })),
        enabled,
      ),
      consoleUrl(eventbridgeRoutes.schedules(group)),
    ),
});

const deleteSchedule = defineTool({
  name: "eventbridge_delete_schedule",
  description: "Deletes schedules of one group.",
  inputSchema: z.strictObject({ group: scheduleGroup, schedules: names("schedule") }),
  annotations: DESTROYS,
  handler: async ({ group, schedules }, { services, consoleUrl }) =>
    bulkResult(
      await services.eventbridge.deleteSchedules(schedules.map((name) => ({ group, name }))),
      consoleUrl(eventbridgeRoutes.schedules(group)),
    ),
});

export const EVENTBRIDGE_TOOLS: ToolGroup = {
  id: EVENTBRIDGE_SERVICE_ID,
  tools: [
    readBus,
    readRule,
    readSchedule,
    testPattern,
    createBus,
    deleteBus,
    putEvent,
    putRule,
    setRuleState,
    deleteRule,
    addTarget,
    removeTarget,
    createScheduleGroup,
    deleteScheduleGroup,
    putSchedule,
    setScheduleState,
    deleteSchedule,
  ],
};
