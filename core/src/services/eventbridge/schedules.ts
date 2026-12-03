import type {
  GetScheduleCommandOutput,
  ScheduleSummary,
  Target,
  UpdateScheduleCommandInput,
} from "@aws-sdk/client-scheduler";
import { DEFAULT_ROLE_ARN } from "#services/lambda/constants.ts";
import { SCHEDULE_STATES } from "./constants.ts";
import {
  ADDABLE_TARGET_KINDS,
  ecsParameters,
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
