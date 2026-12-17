import type {
  GetScheduleCommandOutput,
  ScheduleSummary,
  Target,
  UpdateScheduleCommandInput,
} from "@aws-sdk/client-scheduler";
import type { z } from "zod";
import { taskDefinitionRefOf } from "#services/ecs/arns.ts";
import { DEFAULT_ROLE_ARN } from "#services/lambda/constants.ts";
import {
  AFTER_COMPLETION,
  DEFAULT_FLEXIBLE_MINUTES,
  FALLBACK_TIMEZONE,
  FLEXIBLE_MODES,
  SCHEDULE_STATES,
} from "./constants.ts";
import type { SaveScheduleInput } from "./operations/schedules.ts";
import { buildExpression, parseExpression } from "./scheduleExpression.ts";
import type { ScheduleForm, scheduleSchema } from "./schemas.ts";
import {
  ADDABLE_TARGET_KINDS,
  ecsParameters,
  ecsTargetOf,
  targetKindOfArn,
  type AddableTargetKind,
  type EcsTarget,
} from "./targets.ts";

// ListSchedules rows have no expression, only the target
export interface ScheduleRow {
  name: string;
  group: string;
  arn: string;
  enabled: boolean;
  targetArn: string;
}

export const toScheduleRow = (summary: ScheduleSummary): ScheduleRow => ({
  name: summary.Name ?? "",
  group: summary.GroupName ?? "",
  arn: summary.Arn ?? "",
  enabled: summary.State === SCHEDULE_STATES.enabled,
  targetArn: summary.Target?.Arn ?? "",
});

export type Schedule = GetScheduleCommandOutput;

// UpdateSchedule overwrites the whole schedule: request = GetSchedule result + changes
export function toUpdateInput(
  current: Schedule,
  changes: Partial<UpdateScheduleCommandInput> = {},
): UpdateScheduleCommandInput {
  return {
    Name: current.Name,
    GroupName: current.GroupName,
    ScheduleExpression: current.ScheduleExpression,
    ScheduleExpressionTimezone: current.ScheduleExpressionTimezone,
    StartDate: current.StartDate,
    EndDate: current.EndDate,
    Description: current.Description,
    State: current.State,
    Target: current.Target,
    FlexibleTimeWindow: current.FlexibleTimeWindow,
    KmsKeyArn: current.KmsKeyArn,
    ActionAfterCompletion: current.ActionAfterCompletion,
    ...changes,
  };
}

export function editableTargetKind(target?: Target): AddableTargetKind | undefined {
  const kind = targetKindOfArn(target?.Arn ?? "");
  return ADDABLE_TARGET_KINDS.find((allowed) => allowed === kind);
}

// The form only edits task definition + network; TaskCount, PlatformVersion, launch type, AssignPublicIp…
// of an existing (IaC-made) target are kept
function mergeEcsParameters(ecs: EcsTarget, existing?: Target["EcsParameters"]) {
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

// Unknown parameters of the existing target (retry, DLQ, real RoleArn) are kept on edit
export function buildTarget(
  input: {
    arn: string;
    input: string;
    messageGroupId?: string;
    eventBus?: { source: string; detailType: string };
    ecs?: EcsTarget;
  },
  existing?: Target,
): Target {
  return {
    ...existing,
    Arn: input.arn,
    RoleArn: existing?.RoleArn ?? DEFAULT_ROLE_ARN,
    Input: input.input || undefined,
    SqsParameters: input.messageGroupId ? { MessageGroupId: input.messageGroupId } : undefined,
    EventBridgeParameters: input.eventBus
      ? { Source: input.eventBus.source, DetailType: input.eventBus.detailType }
      : undefined,
    EcsParameters: input.ecs ? mergeEcsParameters(input.ecs, existing?.EcsParameters) : undefined,
  };
}

export function scheduleFormValues(
  group: string,
  existing?: Schedule,
  timezone = FALLBACK_TIMEZONE,
): ScheduleForm {
  const timing = parseExpression(existing?.ScheduleExpression ?? "");
  const target = existing?.Target;
  const ecs = target?.EcsParameters;
  const taskDefinition = ecs?.TaskDefinitionArn
    ? taskDefinitionRefOf(ecs.TaskDefinitionArn)
    : undefined;

  return {
    name: existing?.Name ?? "",
    group,
    description: existing?.Description ?? "",
    kind: existing ? timing.kind : "rate",
    atTime: timing.atTime,
    rateValue: timing.rateValue,
    rateUnit: timing.rateUnit,
    cron: timing.cron,
    timezone: existing?.ScheduleExpressionTimezone ?? timezone,
    deleteAfter: existing ? existing.ActionAfterCompletion === AFTER_COMPLETION.delete : true,
    flexMode: existing?.FlexibleTimeWindow?.Mode ?? FLEXIBLE_MODES.off,
    flexMinutes: String(
      existing?.FlexibleTimeWindow?.MaximumWindowInMinutes ?? DEFAULT_FLEXIBLE_MINUTES,
    ),
    targetKind: existing ? (editableTargetKind(target) ?? "other") : "lambda",
    targetArn: target?.Arn ?? "",
    groupId: target?.SqsParameters?.MessageGroupId ?? "",
    source: target?.EventBridgeParameters?.Source ?? "",
    detailType: target?.EventBridgeParameters?.DetailType ?? "",
    input: target?.Input ?? "",
    enabled: existing ? existing.State === SCHEDULE_STATES.enabled : true,
    taskFamily: taskDefinition?.family ?? "",
    taskRevision: taskDefinition ? String(taskDefinition.revision) : "",
    subnets: ecs?.NetworkConfiguration?.awsvpcConfiguration?.Subnets ?? [],
    securityGroups: ecs?.NetworkConfiguration?.awsvpcConfiguration?.SecurityGroups ?? [],
  };
}

/** A task definition without a revision means the latest one, which the form can't show: keep the ARN unless it changed. */
function ecsChange(
  values: z.output<ReturnType<typeof scheduleSchema>>,
  region: string,
  currentArn?: string,
) {
  const target = ecsTargetOf(values, region);
  if (!currentArn) return target;

  const { family, revision } = taskDefinitionRefOf(currentArn);
  const isSame = values.taskFamily === family && values.taskRevision === String(revision);
  return isSame ? { ...target, taskDefinitionArn: currentArn } : target;
}

/** Edit merges with GetSchedule so StartDate, EndDate and KmsKeyArn survive the overwrite. */
export function toSaveScheduleInput(
  values: z.output<ReturnType<typeof scheduleSchema>>,
  existing: Schedule | undefined,
  { fifoArns, region }: { fifoArns: ReadonlySet<string>; region: string },
): SaveScheduleInput {
  const changes = {
    Description: values.description || undefined,
    ScheduleExpression: buildExpression(values),
    ScheduleExpressionTimezone:
      values.kind === "rate" ? existing?.ScheduleExpressionTimezone : values.timezone,
    FlexibleTimeWindow:
      values.flexMode === FLEXIBLE_MODES.flexible
        ? { Mode: FLEXIBLE_MODES.flexible, MaximumWindowInMinutes: Number(values.flexMinutes) }
        : { Mode: FLEXIBLE_MODES.off },
    Target:
      values.targetKind === "other" && existing?.Target
        ? existing.Target
        : buildTarget(
            {
              arn: values.targetArn,
              input: values.input,
              messageGroupId: fifoArns.has(values.targetArn) ? values.groupId : undefined,
              eventBus:
                values.targetKind === "eventbus"
                  ? { source: values.source, detailType: values.detailType }
                  : undefined,
              ecs:
                values.targetKind === "ecs"
                  ? ecsChange(values, region, existing?.Target?.EcsParameters?.TaskDefinitionArn)
                  : undefined,
            },
            existing?.Target,
          ),
    State: values.enabled ? SCHEDULE_STATES.enabled : SCHEDULE_STATES.disabled,
    ActionAfterCompletion:
      values.kind === "at"
        ? values.deleteAfter
          ? AFTER_COMPLETION.delete
          : AFTER_COMPLETION.keep
        : undefined,
  };

  return existing
    ? toUpdateInput(existing, changes)
    : { Name: values.name, GroupName: values.group, ...changes };
}
