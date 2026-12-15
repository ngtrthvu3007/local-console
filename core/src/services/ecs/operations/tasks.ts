import {
  DescribeTasksCommand,
  RunTaskCommand,
  StopTaskCommand,
  paginateListTasks,
  type ECSClient,
  type RunTaskCommandInput,
} from "@aws-sdk/client-ecs";
import { chunks, collectPages } from "#shared/aws/pagination.ts";
import { runEach } from "#shared/utils/bulk.ts";
import type { LogsService } from "#services/logs/service.ts";
import { taskIdOf } from "#services/ecs/arns.ts";
import {
  DESCRIBE_BATCH,
  LAUNCH_TYPE,
  STOP_REASON,
  type DesiredStatus,
} from "#services/ecs/constants.ts";
import type { RunTaskValues } from "#services/ecs/schemas.ts";
import { runTaskOutcome } from "#services/ecs/tasks.ts";
import { awsvpc } from "./services.ts";

export interface TaskFilter {
  desiredStatus: DesiredStatus;
  serviceName?: string;
}

export interface LogTarget {
  group: string;
  stream: string;
}

async function describeTasks(ecs: ECSClient, cluster: string, arns: readonly string[]) {
  const batches = await Promise.all(
    chunks(arns, DESCRIBE_BATCH.tasks).map(
      async (batch) => (await ecs.send(new DescribeTasksCommand({ cluster, tasks: batch }))).tasks,
    ),
  );
  return batches
    .flatMap((batch) => batch ?? [])
    .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));
}

// Only call once the cluster is known to exist: ListTasks returns 400 for an unknown cluster, and Floci creates "default"
export async function listTasks(ecs: ECSClient, cluster: string, filter: TaskFilter) {
  const arns = await collectPages(
    paginateListTasks({ client: ecs }, { cluster, ...filter }),
    (page) => page.taskArns,
  );
  return describeTasks(ecs, cluster, arns);
}

// Floci doesn't keep tasks across restarts
export const getTask = async (ecs: ECSClient, cluster: string, taskId: string) =>
  (await describeTasks(ecs, cluster, [taskId]))[0] ?? null;

/** A container with neither command nor environment gets no override, so it keeps the task definition's command. */
export const toRunTaskInput = (values: RunTaskValues): RunTaskCommandInput => ({
  cluster: values.cluster,
  taskDefinition: `${values.family}:${values.revision}`,
  count: values.count,
  launchType: LAUNCH_TYPE,
  networkConfiguration: awsvpc(values),
  overrides: {
    containerOverrides: values.overrides
      .filter((override) => override.command || override.environment.length)
      .map((override) => ({
        name: override.container,
        command: override.command,
        environment: override.environment.map(({ key, value }) => ({ name: key, value })),
      })),
  },
});

export const runTask = async (ecs: ECSClient, input: RunTaskCommandInput) =>
  runTaskOutcome(await ecs.send(new RunTaskCommand(input)));

export const stopTasks = (ecs: ECSClient, cluster: string, arns: readonly string[]) =>
  runEach(arns, taskIdOf, (arn) =>
    ecs.send(new StopTaskCommand({ cluster, task: arn, reason: STOP_REASON })),
  );

// Check group and stream first: GetLogEvents returns 400 if either is missing and the browser logs console.error
export async function getTaskLogs(logs: LogsService, { group, stream }: LogTarget) {
  if (!(await logs.logGroupExists(group))) return [];
  if (!(await logs.logStreamExists(group, stream))) return [];
  return logs.readStreamFromHead(group, stream);
}
