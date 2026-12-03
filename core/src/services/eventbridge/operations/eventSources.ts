import type { EventBridgeClient } from "@aws-sdk/client-eventbridge";
import type { SchedulerClient } from "@aws-sdk/client-scheduler";
import { matchesS3Bucket } from "#services/eventbridge/pattern.ts";
import { listBuses } from "./buses.ts";
import { listRules, listTargets } from "./rules.ts";
import { listSchedules } from "./schedules.ts";

interface RuleSource {
  bus: string;
  rule: string;
}

interface ScheduleSource {
  group: string;
  name: string;
}

export interface EventSources {
  rules: RuleSource[];
  schedules: ScheduleSource[];
}

// Floci 2.4.0 has no ListRuleNamesByTarget, so scan bus → rule → target (few locally, in parallel)
export async function listRuleTargets(client: EventBridgeClient) {
  const perBus = await Promise.all(
    (await listBuses(client)).map(async ({ name: bus }) =>
      Promise.all(
        (await listRules(client, bus)).map(async ({ name: rule }) =>
          (await listTargets(client, bus, rule)).map((target) => ({
            bus,
            rule,
            arn: target.Arn ?? "",
          })),
        ),
      ),
    ),
  );

  return perBus.flat(2);
}

export async function listScheduleTargets(client: SchedulerClient) {
  const rows = await listSchedules(client);
  return rows.map((row) => ({ group: row.group, name: row.name, arn: row.targetArn }));
}

export async function listEventSources(
  events: EventBridgeClient,
  scheduler: SchedulerClient,
  matches: (targetArn: string) => boolean,
): Promise<EventSources> {
  const [ruleTargets, scheduleTargets] = await Promise.all([
    listRuleTargets(events),
    listScheduleTargets(scheduler),
  ]);

  const rules = new Map<string, RuleSource>();
  for (const { bus, rule, arn } of ruleTargets)
    if (matches(arn)) rules.set(`${bus}/${rule}`, { bus, rule });

  return {
    rules: [...rules.values()],
    schedules: scheduleTargets
      .filter((schedule) => matches(schedule.arn))
      .map(({ group, name }) => ({ group, name })),
  };
}

export async function listS3EventRules(events: EventBridgeClient, bucket: string) {
  const perBus = await Promise.all(
    (await listBuses(events)).map((bus) => listRules(events, bus.name)),
  );
  return perBus.flat().filter((rule) => matchesS3Bucket(rule.eventPattern, bucket));
}
