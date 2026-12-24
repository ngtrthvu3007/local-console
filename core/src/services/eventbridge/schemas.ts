import type { Target } from "@aws-sdk/client-eventbridge";
import { z } from "zod";
import { SCHEDULE_EXPRESSION_PATTERN } from "#shared/constants.ts";
import { jsonError, prettyJson } from "#shared/utils/json.ts";
import { taskDefinitionRefOf } from "#services/ecs/arns.ts";
import {
  enumOfKeys,
  issueAdder,
  jsonObjectText,
  nameText,
  wholeNumberIn,
  type AddIssue,
} from "#shared/validation/schemas.ts";
import {
  BUS_NAME_MAX_LENGTH,
  DEFAULT_EVENT_DETAIL,
  DEFAULT_EVENT_SOURCE,
  NAME_PATTERN,
  DEFAULT_BUS_NAME,
  NAME_MAX_LENGTH,
  FLEXIBLE_MODES,
  FIFO_DEAD_LETTER_MESSAGE,
  INPUT_MODES,
  NO_DEAD_LETTER_QUEUE,
  RATE_UNITS,
  RETRY_ATTEMPTS,
  RULE_TYPES,
  SCHEDULE_KINDS,
} from "./constants.ts";
import { patternError } from "./pattern.ts";
import { timingErrors } from "./scheduleExpression.ts";
import {
  ADDABLE_TARGET_KINDS,
  inputModeOf,
  inputPathError,
  inputPathsError,
  inputTemplateError,
  type AddableTargetKind,
} from "./targets.ts";

const nameSchema = (label: string, maxLength: number) =>
  nameText(
    `${label} name`,
    maxLength,
    NAME_PATTERN,
    "Use only letters, numbers, periods (.), hyphens (-) and underscores (_).",
  );

export const createBusSchema = z.object({
  name: nameSchema("an event bus", BUS_NAME_MAX_LENGTH).refine(
    (name) => name !== DEFAULT_BUS_NAME,
    `"${DEFAULT_BUS_NAME}" already exists.`,
  ),
});

export const sendEventsSchema = z.object({
  bus: z.string().min(1, "Choose an event bus."),
  source: z.string().trim().min(1, "Enter a source."),
  detailType: z.string().trim().min(1, "Enter a detail type."),
  detail: jsonObjectText.min(1, "Enter the event detail."),
});

export const SEND_EVENT_DEFAULTS: z.input<typeof sendEventsSchema> = {
  bus: DEFAULT_BUS_NAME,
  source: DEFAULT_EVENT_SOURCE,
  detailType: "",
  detail: DEFAULT_EVENT_DETAIL,
};

export const ruleSchema = z
  .object({
    bus: z.string().min(1, "Choose an event bus."),
    name: nameSchema("a rule", NAME_MAX_LENGTH),
    description: z.string().trim(),
    type: enumOfKeys(RULE_TYPES),
    eventPattern: z.string(),
    scheduleExpression: z.string().trim(),
    enabled: z.boolean(),
  })
  .superRefine((values, context) => {
    const addIssue = issueAdder(context);

    if (values.type === "pattern") {
      const error = patternError(values.eventPattern);
      if (error) addIssue("eventPattern", error);
    } else if (values.bus !== DEFAULT_BUS_NAME) {
      addIssue("type", `Schedule rules only run on the ${DEFAULT_BUS_NAME} bus.`);
    } else if (!SCHEDULE_EXPRESSION_PATTERN.test(values.scheduleExpression)) {
      addIssue("scheduleExpression", "Enter rate(...) or cron(...).");
    }
  });

export type RuleForm = z.input<typeof ruleSchema>;

// Floci requires a real subnet. Empty defaults so other target kinds' forms needn't declare them
const ecsTargetFields = {
  taskFamily: z.string().default(""),
  taskRevision: z.string().default(""),
  subnets: z.array(z.string()).default([]),
  securityGroups: z.array(z.string()).default([]),
};

function checkEcsTarget(
  values: { taskFamily: string; taskRevision: string; subnets: string[] },
  addIssue: AddIssue,
) {
  if (!values.taskFamily) addIssue("taskFamily", "Choose a task definition.");
  if (!values.taskRevision) addIssue("taskRevision", "Choose a revision.");
  if (!values.subnets.length) addIssue("subnets", "Choose at least one subnet.");
}

export const addTargetSchema = (fifoArns: ReadonlySet<string>) =>
  z
    .object({
      kind: z.enum(ADDABLE_TARGET_KINDS),
      arn: z.string().min(1, "Choose a resource."),
      groupId: z.string().trim(),
      ...ecsTargetFields,
      inputMode: enumOfKeys(INPUT_MODES).default("matched"),
      inputPaths: z.string().default(""),
      inputTemplate: z.string().default(""),
      constantInput: z.string().default(""),
      inputPath: z.string().default(""),
      deadLetterArn: z.string().default(NO_DEAD_LETTER_QUEUE),
      retryAttempts: wholeNumberIn(RETRY_ATTEMPTS).prefault(String(RETRY_ATTEMPTS.max)),
    })
    .superRefine((values, context) => {
      const addIssue = issueAdder(context);
      if (fifoArns.has(values.arn) && !values.groupId)
        addIssue("groupId", "Enter a message group ID.");
      if (values.kind === "ecs") checkEcsTarget(values, addIssue);
      if (fifoArns.has(values.deadLetterArn)) addIssue("deadLetterArn", FIFO_DEAD_LETTER_MESSAGE);
      if (values.inputMode === "constant") {
        const constantError = values.constantInput.trim()
          ? jsonError(values.constantInput)
          : "Enter the input, as JSON.";
        if (constantError) addIssue("constantInput", constantError);
      }
      const pathError = values.inputMode === "path" && inputPathError(values.inputPath);
      if (pathError) addIssue("inputPath", pathError);
      if (values.inputMode !== "transformer") return;
      const pathsError = inputPathsError(values.inputPaths);
      if (pathsError) addIssue("inputPaths", pathsError);
      const templateError = inputTemplateError(values.inputTemplate);
      if (templateError) addIssue("inputTemplate", templateError);
    });

type AddTargetForm = z.input<ReturnType<typeof addTargetSchema>>;

export const ADD_TARGET_DEFAULTS: AddTargetForm = {
  kind: "lambda",
  arn: "",
  groupId: "",
  taskFamily: "",
  taskRevision: "",
  subnets: [],
  securityGroups: [],
  inputMode: "matched",
  inputPaths: "",
  inputTemplate: "",
  constantInput: "",
  inputPath: "",
  deadLetterArn: NO_DEAD_LETTER_QUEUE,
  retryAttempts: String(RETRY_ATTEMPTS.max),
};

export function targetFormOf(target: Target, kind: AddableTargetKind): Required<AddTargetForm> {
  const ecs = target.EcsParameters;
  const network = ecs?.NetworkConfiguration?.awsvpcConfiguration;
  const taskDefinition = ecs?.TaskDefinitionArn
    ? taskDefinitionRefOf(ecs.TaskDefinitionArn)
    : undefined;
  const transformer = target.InputTransformer;

  return {
    kind,
    arn: target.Arn ?? "",
    groupId: target.SqsParameters?.MessageGroupId ?? "",
    taskFamily: taskDefinition?.family ?? "",
    taskRevision: taskDefinition?.revision?.toString() ?? "",
    subnets: network?.Subnets ?? [],
    securityGroups: network?.SecurityGroups ?? [],
    inputMode: inputModeOf(target),
    inputPaths: transformer?.InputPathsMap ? prettyJson(transformer.InputPathsMap) : "",
    inputTemplate: transformer?.InputTemplate ?? "",
    constantInput: target.Input ?? "",
    inputPath: target.InputPath ?? "",
    deadLetterArn: target.DeadLetterConfig?.Arn ?? NO_DEAD_LETTER_QUEUE,
    retryAttempts: String(target.RetryPolicy?.MaximumRetryAttempts ?? RETRY_ATTEMPTS.max),
  };
}

const SCHEDULE_TARGET_IDS = [...ADDABLE_TARGET_KINDS, "other"] as const;

const FLEXIBLE_MINUTES = { min: 1, max: 1440 };

const JSON_INPUT_TARGET_KINDS: ReadonlySet<string> = new Set([
  "lambda",
  "eventbus",
  "stepfunctions",
]);

export const scheduleSchema = (fifoArns: ReadonlySet<string>) =>
  z
    .object({
      name: nameSchema("a schedule", NAME_MAX_LENGTH),
      group: z.string().min(1, "Choose a schedule group."),
      description: z.string().trim(),
      kind: enumOfKeys(SCHEDULE_KINDS),
      atTime: z.string(),
      rateValue: z.string().trim(),
      rateUnit: z.enum(RATE_UNITS),
      cron: z.string(),
      timezone: z.string().min(1, "Choose a time zone."),
      deleteAfter: z.boolean(),
      flexMode: z.enum(FLEXIBLE_MODES),
      flexMinutes: z.string().trim(),
      targetKind: z.enum(SCHEDULE_TARGET_IDS),
      targetArn: z.string(),
      groupId: z.string().trim(),
      source: z.string().trim(),
      detailType: z.string().trim(),
      input: z.string(),
      enabled: z.boolean(),
      ...ecsTargetFields,
    })
    .superRefine((values, context) => {
      const addIssue = issueAdder(context);

      for (const [path, message] of Object.entries(timingErrors(values))) addIssue(path, message);

      const flex = wholeNumberIn(FLEXIBLE_MINUTES).safeParse(values.flexMinutes);
      if (values.flexMode === FLEXIBLE_MODES.flexible && !flex.success)
        addIssue("flexMinutes", flex.error.issues[0].message);

      if (values.targetKind === "other") return;
      if (!values.targetArn) addIssue("targetArn", "Choose a resource.");
      if (fifoArns.has(values.targetArn) && !values.groupId)
        addIssue("groupId", "Enter a message group ID.");

      if (values.targetKind === "ecs") checkEcsTarget(values, addIssue);

      if (values.targetKind === "eventbus") {
        if (!values.source) addIssue("source", "Enter a source.");
        if (!values.detailType) addIssue("detailType", "Enter a detail type.");
      }

      // Floci takes any text for SQS and SNS targets, but only JSON for Lambda, event buses and state machines
      if (JSON_INPUT_TARGET_KINDS.has(values.targetKind)) {
        const error = jsonError(values.input);
        if (error) addIssue("input", error);
      }
    });

export type ScheduleForm = z.input<ReturnType<typeof scheduleSchema>>;

export const createGroupSchema = z.object({ name: nameSchema("a group", NAME_MAX_LENGTH) });
