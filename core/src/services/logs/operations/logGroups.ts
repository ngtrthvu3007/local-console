import {
  CreateLogGroupCommand,
  DeleteLogGroupCommand,
  DeleteRetentionPolicyCommand,
  PutRetentionPolicyCommand,
  paginateDescribeLogGroups,
  type CloudWatchLogsClient,
} from "@aws-sdk/client-cloudwatch-logs";
import { collectPages } from "#shared/aws/pagination.ts";
import { runEach } from "#shared/utils/bulk.ts";
import { findLogGroup } from "./events.ts";

// Floci ignores logGroupNamePattern, so filter by prefix here
export const listLogGroups = (logs: CloudWatchLogsClient, prefix: string) =>
  collectPages(
    paginateDescribeLogGroups({ client: logs }, { logGroupNamePrefix: prefix || undefined }),
    (page) => page.logGroups,
  );

export const getLogGroup = async (logs: CloudWatchLogsClient, name: string) =>
  (await findLogGroup(logs, name)) ?? null;

export async function createLogGroup(
  logs: CloudWatchLogsClient,
  { name, days }: { name: string; days?: number },
) {
  await logs.send(new CreateLogGroupCommand({ logGroupName: name }));
  // The group is created: if retention fails, still return it (so its page opens) with the error instead of throwing
  const retentionError =
    days === undefined
      ? undefined
      : await logs
          .send(new PutRetentionPolicyCommand({ logGroupName: name, retentionInDays: days }))
          .then(
            () => undefined,
            (error: unknown) => error,
          );
  return { name, retentionError };
}

export const deleteLogGroup = (logs: CloudWatchLogsClient, name: string) =>
  logs.send(new DeleteLogGroupCommand({ logGroupName: name }));

export const deleteLogGroups = (logs: CloudWatchLogsClient, names: readonly string[]) =>
  runEach(names, String, (name) => logs.send(new DeleteLogGroupCommand({ logGroupName: name })));

// undefined = Never expire: AWS removes retention via DeleteRetentionPolicy
export async function putRetention(
  logs: CloudWatchLogsClient,
  { name, days }: { name: string; days: number | undefined },
) {
  if (days === undefined) await logs.send(new DeleteRetentionPolicyCommand({ logGroupName: name }));
  else
    await logs.send(new PutRetentionPolicyCommand({ logGroupName: name, retentionInDays: days }));
}
