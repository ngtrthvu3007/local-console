import {
  DeleteRuleCommand,
  DescribeRuleCommand,
  DisableRuleCommand,
  EnableRuleCommand,
  ListRulesCommand,
  ListTargetsByRuleCommand,
  PutRuleCommand,
  PutTargetsCommand,
  RemoveTargetsCommand,
  TestEventPatternCommand,
  type EventBridgeClient,
  type InputTransformer,
  type Target,
} from "@aws-sdk/client-eventbridge";
import { allPages } from "#shared/aws/pagination.ts";
import { runEach } from "#shared/utils/bulk.ts";
import { DEFAULT_ROLE_ARN } from "#services/lambda/constants.ts";
import {
  RULE_STATES,
  SELF_TARGET_MESSAGE,
  type RuleType,
} from "#services/eventbridge/constants.ts";
import { toRule, type Rule } from "#services/eventbridge/rules.ts";
import {
  busNameOfArn,
  ecsParameters,
  targetKindOfArn,
  type EcsTarget,
} from "#services/eventbridge/targets.ts";

export interface RuleRow extends Rule {
  targets: number;
}

export interface PutRuleInput {
  bus: string;
  name: string;
  description: string;
  type: RuleType;
  eventPattern: string;
  scheduleExpression: string;
  enabled: boolean;
}

export interface AddTargetInput {
  arn: string;
  id: string;
  messageGroupId?: string; // queue FIFO
  ecs?: EcsTarget;
  inputTransformer?: InputTransformer;
  deadLetterArn?: string;
  retryAttempts?: number;
}

export interface PatternTestInput {
  pattern: string;
  event: string;
}

export const listRules = (events: EventBridgeClient, bus: string) =>
  allPages(async (nextToken) => {
    const page = await events.send(
      new ListRulesCommand({ EventBusName: bus, NextToken: nextToken }),
    );
    // Floci may omit EventBusName, so set the bus that was queried
    return {
      items: (page.Rules ?? []).map((rule) => ({ ...toRule(rule), bus })),
      nextToken: page.NextToken,
    };
  });

export const listTargets = (events: EventBridgeClient, bus: string, rule: string) =>
  allPages<Target>(async (nextToken) => {
    const page = await events.send(
      new ListTargetsByRuleCommand({ EventBusName: bus, Rule: rule, NextToken: nextToken }),
    );
    return { items: page.Targets ?? [], nextToken: page.NextToken };
  });

// Few rules locally, so count targets per rule in parallel
export async function listRuleRows(events: EventBridgeClient, bus: string): Promise<RuleRow[]> {
  const rules = await listRules(events, bus);
  return Promise.all(
    rules.map(async (rule) => ({
      ...rule,
      targets: (await listTargets(events, bus, rule.name)).length,
    })),
  );
}

export const getRule = async (events: EventBridgeClient, bus: string, name: string) => ({
  ...toRule(await events.send(new DescribeRuleCommand({ EventBusName: bus, Name: name }))),
  // Floci may omit EventBusName from the result
  bus,
});

/** PutRule overwrites the whole rule: on edit keep what the form lacks (the role, the second half of a rule with a pattern and a schedule). */
export const putRule = (events: EventBridgeClient, input: PutRuleInput, existing?: Rule) => {
  const both = existing?.eventPattern && existing.scheduleExpression ? existing : undefined;

  return events.send(
    new PutRuleCommand({
      EventBusName: input.bus,
      Name: input.name,
      Description: input.description || undefined,
      EventPattern: input.type === "pattern" ? input.eventPattern : both?.eventPattern,
      ScheduleExpression:
        input.type === "schedule" ? input.scheduleExpression : both?.scheduleExpression,
      State: input.enabled ? RULE_STATES.enabled : RULE_STATES.disabled,
      RoleArn: existing?.roleArn,
    }),
  );
};

export const setRulesEnabled = (
  events: EventBridgeClient,
  rules: readonly Pick<Rule, "bus" | "name">[],
  enabled: boolean,
) =>
  runEach(
    rules,
    (rule) => rule.name,
    (rule) => {
      const input = { EventBusName: rule.bus, Name: rule.name };
      return events.send(enabled ? new EnableRuleCommand(input) : new DisableRuleCommand(input));
    },
  );

// AWS won't delete a rule that has targets, so remove them first
export async function deleteRule(events: EventBridgeClient, bus: string, rule: string) {
  const ids = (await listTargets(events, bus, rule)).map((target) => target.Id ?? "");
  if (ids.length)
    await events.send(new RemoveTargetsCommand({ EventBusName: bus, Rule: rule, Ids: ids }));
  await events.send(new DeleteRuleCommand({ EventBusName: bus, Name: rule }));
}

export const deleteRules = (
  events: EventBridgeClient,
  rules: readonly Pick<Rule, "bus" | "name">[],
) =>
  runEach(
    rules,
    (rule) => rule.name,
    (rule) => deleteRule(events, rule.bus, rule.name),
  );

export const testPattern = async (
  events: EventBridgeClient,
  { pattern, event }: PatternTestInput,
) =>
  (await events.send(new TestEventPatternCommand({ EventPattern: pattern, Event: event })))
    .Result === true;

/** A target takes one kind of input, so a transformer replaces a constant input or input path. */
const inputOf = (transformer?: InputTransformer) =>
  transformer
    ? { InputTransformer: transformer, Input: undefined, InputPath: undefined }
    : { InputTransformer: undefined };

/** PutTargets replaces the whole target: an edit passes `existing` so what the form lacks (constant input, retry age, other parameters) is kept. */
export async function addTarget(
  events: EventBridgeClient,
  bus: string,
  rule: string,
  { arn, id, messageGroupId, ecs, inputTransformer, deadLetterArn, retryAttempts }: AddTargetInput,
  existing?: Target,
) {
  if (targetKindOfArn(arn) === "eventbus" && busNameOfArn(arn) === bus)
    throw new Error(SELF_TARGET_MESSAGE);

  const result = await events.send(
    new PutTargetsCommand({
      EventBusName: bus,
      Rule: rule,
      Targets: [
        {
          ...existing,
          ...inputOf(inputTransformer),
          Id: id,
          Arn: arn,
          SqsParameters: messageGroupId ? { MessageGroupId: messageGroupId } : undefined,
          // AWS requires a role for ECS targets; Floci doesn't check, so use the placeholder role like schedules
          RoleArn: ecs ? DEFAULT_ROLE_ARN : existing?.RoleArn,
          EcsParameters: ecs ? { ...existing?.EcsParameters, ...ecsParameters(ecs) } : undefined,
          DeadLetterConfig: deadLetterArn ? { Arn: deadLetterArn } : undefined,
          RetryPolicy:
            retryAttempts === undefined
              ? existing?.RetryPolicy
              : { ...existing?.RetryPolicy, MaximumRetryAttempts: retryAttempts },
        },
      ],
    }),
  );
  // PutTargets reports per-target errors here instead of throwing
  if (result.FailedEntryCount)
    throw new Error(result.FailedEntries?.[0]?.ErrorMessage ?? "Couldn't add the target");
}

export const removeTargets = (
  events: EventBridgeClient,
  bus: string,
  rule: string,
  ids: readonly string[],
) => events.send(new RemoveTargetsCommand({ EventBusName: bus, Rule: rule, Ids: [...ids] }));
