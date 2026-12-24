import type { Target } from "@aws-sdk/client-eventbridge";
import { ARN_SEPARATOR, lastArnPart } from "#shared/utils/arn.ts";
import { jsonError, jsonObjectError } from "#shared/utils/json.ts";
import { clusterNameOf, taskDefinitionArn } from "#services/ecs/arns.ts";
import { LAUNCH_TYPE } from "#services/ecs/constants.ts";
import { INPUT_MODES, TARGET_INPUT_LABELS } from "./constants.ts";
import type { AddTargetInput } from "./operations/rules.ts";
import type { addTargetSchema } from "./schemas.ts";
import type { z } from "zod";

const ARN_SERVICE_INDEX = 2;
export const MAX_TARGET_ID_LENGTH = 64;

export const TARGET_KINDS = {
  lambda: "Lambda",
  sqs: "SQS",
  sns: "SNS",
  eventbus: "Event bus",
  stepfunctions: "Step Functions",
  kinesis: "Kinesis",
  ecs: "ECS task",
  other: "Other",
} as const;
type TargetKind = keyof typeof TARGET_KINDS;
export const ADDABLE_TARGET_KINDS = [
  "lambda",
  "sqs",
  "sns",
  "eventbus",
  "stepfunctions",
  "ecs",
] as const;
export type AddableTargetKind = (typeof ADDABLE_TARGET_KINDS)[number];

const KIND_BY_ARN_SERVICE: Record<string, TargetKind> = {
  lambda: "lambda",
  sqs: "sqs",
  sns: "sns",
  events: "eventbus",
  states: "stepfunctions",
  kinesis: "kinesis",
  ecs: "ecs",
};

export const targetKindOfArn = (arn: string): TargetKind =>
  KIND_BY_ARN_SERVICE[arn.split(ARN_SEPARATOR)[ARN_SERVICE_INDEX] ?? ""] ?? "other";

export const addableKindOf = (arn: string) =>
  ADDABLE_TARGET_KINDS.find((kind) => kind === targetKindOfArn(arn));

// "arn:aws:lambda:r:0:function:fn:prod" → "prod"; undefined without a version / alias
const FUNCTION_QUALIFIER_INDEX = 7;
export const qualifierOfArn = (arn: string) => arn.split(ARN_SEPARATOR)[FUNCTION_QUALIFIER_INDEX];

const BUS_ARN_MARKER = "event-bus/";
export const busNameOfArn = (arn: string) => arn.split(BUS_ARN_MARKER).pop() ?? arn;

// AWS rule: a target Id is 1–64 chars without "/", which bus ("event-bus/<name>") and cluster
// ("cluster/<name>") names contain
const resourceNameOf = (kind: TargetKind, arn: string) => {
  if (kind === "eventbus") return busNameOfArn(arn);
  if (kind === "ecs") return clusterNameOf(arn);
  if (kind === "lambda" && qualifierOfArn(arn)) return arn.split(ARN_SEPARATOR).slice(-2).join("-");
  return lastArnPart(arn);
};

// qualifier separates targets on the same resource (ECS: task definition families on one cluster)
export const targetId = (kind: TargetKind, arn: string, qualifier?: string) =>
  [kind, resourceNameOf(kind, arn), qualifier]
    .filter(Boolean)
    .join("-")
    .slice(0, MAX_TARGET_ID_LENGTH);

export interface EcsTarget {
  taskDefinitionArn: string;
  subnets: string[];
  securityGroups: string[];
}

// Same shape for the EventBridge and Scheduler SDKs: "awsvpcConfiguration" is lowercase, "Subnets" capitalized.
// Without network config Floci only logs an error to its own log
const ecsParameters = (target: EcsTarget) => ({
  TaskDefinitionArn: target.taskDefinitionArn,
  LaunchType: LAUNCH_TYPE,
  TaskCount: 1,
  NetworkConfiguration: {
    awsvpcConfiguration: {
      Subnets: target.subnets,
      SecurityGroups: target.securityGroups.length ? target.securityGroups : undefined,
    },
  },
});

// The form only edits task definition + network; TaskCount, PlatformVersion, launch type, AssignPublicIp…
// of an existing (IaC-made) target are kept
export function mergeEcsParameters<
  T extends { NetworkConfiguration?: { awsvpcConfiguration?: object } },
>(ecs: EcsTarget, existing?: T) {
  const fromForm = ecsParameters(ecs);
  return {
    ...fromForm,
    ...existing,
    TaskDefinitionArn: fromForm.TaskDefinitionArn,
    NetworkConfiguration: {
      awsvpcConfiguration: {
        ...existing?.NetworkConfiguration?.awsvpcConfiguration,
        ...fromForm.NetworkConfiguration.awsvpcConfiguration,
      },
    },
  };
}

export const ecsTargetOf = (
  values: { taskFamily: string; taskRevision: string; subnets: string[]; securityGroups: string[] },
  region: string,
): EcsTarget => ({
  taskDefinitionArn: taskDefinitionArn(region, values.taskFamily, values.taskRevision),
  subnets: values.subnets,
  securityGroups: values.securityGroups,
});

const JSON_PATH_PREFIX = "$";
const TEMPLATE_PLACEHOLDER = /<[^<>\s]+>/g;
const JSON_OBJECT_START = "{";
const PLACEHOLDER_FILLER = "null";

export function inputPathsError(text: string) {
  const error = jsonObjectError(text);
  if (error || !text.trim()) return error;
  const paths: unknown[] = Object.values(JSON.parse(text));
  const allPaths = paths.every(
    (path) => typeof path === "string" && path.startsWith(JSON_PATH_PREFIX),
  );
  return allPaths ? undefined : "Each value must be a JSONPath, such as $.detail.id.";
}

// A template that is a JSON object must stay JSON once each <placeholder> is filled;
// text templates are free-form
export function inputTemplateError(template: string) {
  if (!template.trim()) return "Enter an input template.";
  if (!template.trimStart().startsWith(JSON_OBJECT_START)) return undefined;
  return jsonError(template.replace(TEMPLATE_PLACEHOLDER, PLACEHOLDER_FILLER));
}

export const inputModeOf = (target: Target): keyof typeof INPUT_MODES => {
  if (target.InputTransformer) return "transformer";
  if (target.Input !== undefined) return "constant";
  if (target.InputPath !== undefined) return "path";
  return "matched";
};

export const targetInputLabel = (target: Target) => TARGET_INPUT_LABELS[inputModeOf(target)];

export const inputPathError = (path: string) =>
  path.trim().startsWith(JSON_PATH_PREFIX) ? undefined : "Enter a JSONPath, such as $.detail.";

export const toAddTargetInput = (
  values: z.output<ReturnType<typeof addTargetSchema>>,
  { fifoArns, region }: { fifoArns: ReadonlySet<string>; region: string },
): AddTargetInput => ({
  arn: values.arn,
  id: targetId(values.kind, values.arn, values.kind === "ecs" ? values.taskFamily : undefined),
  messageGroupId: fifoArns.has(values.arn) ? values.groupId : undefined,
  ecs: values.kind === "ecs" ? ecsTargetOf(values, region) : undefined,
  inputTransformer:
    values.inputMode === "transformer"
      ? {
          InputPathsMap: values.inputPaths.trim() ? JSON.parse(values.inputPaths) : undefined,
          InputTemplate: values.inputTemplate,
        }
      : undefined,
  input: values.inputMode === "constant" ? values.constantInput : undefined,
  inputPath: values.inputMode === "path" ? values.inputPath.trim() : undefined,
  deadLetterArn: values.deadLetterArn || undefined,
  retryAttempts: values.retryAttempts,
});
