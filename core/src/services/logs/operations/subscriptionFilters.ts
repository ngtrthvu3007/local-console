import {
  DeleteSubscriptionFilterCommand,
  DescribeSubscriptionFiltersCommand,
  PutSubscriptionFilterCommand,
  type CloudWatchLogsClient,
} from "@aws-sdk/client-cloudwatch-logs";
import { runEach } from "#shared/utils/bulk.ts";
import { logGroupExists } from "./events.ts";

export interface NewSubscriptionFilter {
  name: string;
  filterPattern: string;
  destinationArn: string;
}

export async function listSubscriptionFilters(logs: CloudWatchLogsClient, group: string) {
  // Describe returns 400 for a deleted group: check first, as listLogEvents does
  if (!(await logGroupExists(logs, group))) return [];
  const { subscriptionFilters = [] } = await logs.send(
    new DescribeSubscriptionFiltersCommand({ logGroupName: group }),
  );
  return subscriptionFilters;
}

/** Put overwrites the filter, so the fields the form lacks (distribution, role, system fields) come from the current one. No AddPermission: Floci doesn't check it. */
export async function putSubscriptionFilter(
  logs: CloudWatchLogsClient,
  group: string,
  { name, filterPattern, destinationArn }: NewSubscriptionFilter,
) {
  const existing = (await listSubscriptionFilters(logs, group)).find(
    (filter) => filter.filterName === name,
  );

  return logs.send(
    new PutSubscriptionFilterCommand({
      ...existing,
      logGroupName: group,
      filterName: name,
      filterPattern,
      destinationArn,
    }),
  );
}

export const deleteSubscriptionFilters = (
  logs: CloudWatchLogsClient,
  group: string,
  names: readonly string[],
) =>
  runEach(names, String, (name) =>
    logs.send(new DeleteSubscriptionFilterCommand({ logGroupName: group, filterName: name })),
  );
