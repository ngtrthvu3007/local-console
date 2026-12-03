import type { CloudWatchLogsClient } from "@aws-sdk/client-cloudwatch-logs";
import { bindClient } from "#shared/utils/bindClient.ts";
import {
  listLogEvents,
  logGroupExists,
  logStreamExists,
  readLogMessages,
} from "./operations/events.ts";
import {
  createLogGroup,
  deleteLogGroup,
  deleteLogGroups,
  getLogGroup,
  listLogGroups,
  putRetention,
} from "./operations/logGroups.ts";
import {
  getStreamEventsPage,
  listLogStreams,
  readStreamFromHead,
  sendTestEvent,
} from "./operations/logStreams.ts";
import {
  deleteSubscriptionFilters,
  listSubscriptionFilters,
  putSubscriptionFilter,
} from "./operations/subscriptionFilters.ts";

export const createLogsService = (logs: CloudWatchLogsClient) =>
  bindClient(logs, {
    logGroupExists,
    logStreamExists,
    listLogEvents,
    readLogMessages,
    listLogGroups,
    getLogGroup,
    createLogGroup,
    deleteLogGroup,
    deleteLogGroups,
    putRetention,
    listLogStreams,
    getStreamEventsPage,
    readStreamFromHead,
    sendTestEvent,
    listSubscriptionFilters,
    putSubscriptionFilter,
    deleteSubscriptionFilters,
  });

export type LogsService = ReturnType<typeof createLogsService>;
