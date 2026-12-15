import { DEFAULT_EVENT_PATTERN, RULE_STATES, type RuleType } from "./constants.ts";
import type { RuleForm } from "./schemas.ts";

export interface Rule {
  name: string;
  bus: string;
  arn: string;
  description?: string;
  eventPattern?: string;
  scheduleExpression?: string;
  roleArn?: string;
  enabled: boolean;
}

interface RuleLike {
  Name?: string;
  EventBusName?: string;
  Arn?: string;
  Description?: string;
  EventPattern?: string;
  ScheduleExpression?: string;
  RoleArn?: string;
  State?: string;
}

export const toRule = (rule: RuleLike): Rule => ({
  name: rule.Name ?? "",
  bus: rule.EventBusName ?? "",
  arn: rule.Arn ?? "",
  description: rule.Description || undefined,
  eventPattern: rule.EventPattern || undefined,
  scheduleExpression: rule.ScheduleExpression || undefined,
  roleArn: rule.RoleArn || undefined,
  enabled: rule.State === RULE_STATES.enabled,
});

export const ruleType = (rule: Rule): RuleType =>
  rule.scheduleExpression ? "schedule" : "pattern";

export const ruleFormValues = (bus: string, existing?: Rule): RuleForm => ({
  bus,
  name: existing?.name ?? "",
  description: existing?.description ?? "",
  type: existing ? ruleType(existing) : "pattern",
  eventPattern: existing?.eventPattern ?? DEFAULT_EVENT_PATTERN,
  scheduleExpression: existing?.scheduleExpression ?? "",
  enabled: existing?.enabled ?? true,
});
