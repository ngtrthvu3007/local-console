import type { Failure, Task } from "@aws-sdk/client-ecs";
import { DETAIL_SEPARATOR } from "#shared/constants.ts";

const FAILURE_SEPARATOR = "; ";

const failureText = (failure: Failure) =>
  [failure.arn, failure.reason, failure.detail].filter(Boolean).join(": ");

// RunTask reports tasks that couldn't start in failures instead of throwing; throw only when none started
export function runTaskOutcome(result: { tasks?: Task[]; failures?: Failure[] }) {
  const tasks = result.tasks ?? [];
  const failures = (result.failures ?? []).map(failureText);
  if (!tasks.length) throw new Error(failures.join(FAILURE_SEPARATOR));
  return { tasks, count: tasks.length, failures };
}

export function exitCodeText(task: Pick<Task, "containers">) {
  const exited = (task.containers ?? []).filter((container) => container.exitCode !== undefined);
  if (!exited.length) return undefined;
  if (exited.length === 1) return String(exited[0].exitCode);
  return exited
    .map((container) => `${container.name} ${container.exitCode}`)
    .join(DETAIL_SEPARATOR);
}

interface NetworkValues {
  subnets: string[];
  securityGroups: string[];
}

export const withDefaultNetwork = <T extends NetworkValues>(
  values: T,
  defaults: NetworkValues,
): T =>
  values.subnets.length || values.securityGroups.length
    ? values
    : { ...values, subnets: defaults.subnets, securityGroups: defaults.securityGroups };
