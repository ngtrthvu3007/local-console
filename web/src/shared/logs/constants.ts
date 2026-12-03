import { MILLISECONDS_PER_SECOND } from "@localconsole/core/shared";

export const LOGS_QUERY_ROOT = "logs";
// Except for groups, segment 3 of the key is the group name; useDeleteLogGroups relies on it
export const LOGS_KEYS = {
  groups: "groups",
  group: "group",
  events: "events",
  streams: "streams",
  stream: "stream",
  subscriptions: "subscriptions",
} as const;

export const LOG_REFRESH_INTERVAL_MS = 5 * MILLISECONDS_PER_SECOND;
