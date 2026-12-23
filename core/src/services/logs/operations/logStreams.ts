import {
  CreateLogStreamCommand,
  GetLogEventsCommand,
  PutLogEventsCommand,
  paginateDescribeLogStreams,
  type CloudWatchLogsClient,
  type OutputLogEvent,
} from "@aws-sdk/client-cloudwatch-logs";
import { collectPages } from "#shared/aws/pagination.ts";
import { logGroupExists, logStreamExists } from "./events.ts";

export async function listLogStreams(logs: CloudWatchLogsClient, group: string) {
  // Describe returns 400 for a deleted group: check first, as listLogEvents does
  if (!(await logGroupExists(logs, group))) return [];

  return collectPages(
    paginateDescribeLogStreams(
      { client: logs },
      { logGroupName: group, orderBy: "LastEventTime", descending: true },
    ),
    (page) => page.logStreams,
  );
}

export interface StreamEventsPage {
  missing?: boolean;
  // Oldest first, as the API returns them
  events: OutputLogEvent[];
  backwardToken?: string;
}

// One page of a stream's events, going backward from the end (like AWS) via nextBackwardToken.
// Floci returns the same token, or an empty page, once older events run out
export async function getStreamEventsPage(
  logs: CloudWatchLogsClient,
  {
    group,
    stream,
    token,
    limit,
  }: { group: string; stream: string; token?: string; limit?: number },
): Promise<StreamEventsPage> {
  if (!token && !(await logStreamExists(logs, group, stream))) return { missing: true, events: [] };

  const { events = [], nextBackwardToken } = await logs.send(
    new GetLogEventsCommand({
      logGroupName: group,
      logStreamName: stream,
      startFromHead: false,
      nextToken: token,
      limit,
    }),
  );
  const fullPage = limit === undefined || events.length >= limit;
  const hasOlder = events.length > 0 && fullPage && nextBackwardToken !== token;
  return { events, backwardToken: hasOlder ? nextBackwardToken : undefined };
}

export async function sendTestEvent(
  logs: CloudWatchLogsClient,
  { group, stream, message }: { group: string; stream: string; message: string },
) {
  if (!(await logStreamExists(logs, group, stream)))
    await logs.send(new CreateLogStreamCommand({ logGroupName: group, logStreamName: stream }));
  await logs.send(
    new PutLogEventsCommand({
      logGroupName: group,
      logStreamName: stream,
      logEvents: [{ timestamp: Date.now(), message }],
    }),
  );
}

// Only the first GetLogEvents page (up to 10,000 events), enough for a local task run
export const readStreamFromHead = async (
  logs: CloudWatchLogsClient,
  group: string,
  stream: string,
) =>
  (
    await logs.send(
      new GetLogEventsCommand({ logGroupName: group, logStreamName: stream, startFromHead: true }),
    )
  ).events ?? [];
