import { servicePath, withQuery } from "#shared/utils/paths.ts";

export const LOGS_SERVICE_ID = "logs";

export const GROUP_TABS = {
  search: "search",
  streams: "streams",
  subscriptions: "subscription-filters",
} as const;

// Group / stream names contain "/", "#", "[", so they go in the query string, not the path
export const SEARCH_PARAMS = { group: "group", stream: "stream" } as const;

export const LOGS_ROUTE_PATTERNS = {
  groups: "groups",
  group: "groups/detail",
  stream: "groups/stream",
} as const;

const fullPath = servicePath(LOGS_SERVICE_ID);

export const logsRoutes = {
  groups: fullPath(LOGS_ROUTE_PATTERNS.groups),
  group: (name: string) =>
    withQuery(fullPath(LOGS_ROUTE_PATTERNS.group), { [SEARCH_PARAMS.group]: name }),
  stream: (group: string, stream: string) =>
    withQuery(fullPath(LOGS_ROUTE_PATTERNS.stream), {
      [SEARCH_PARAMS.group]: group,
      [SEARCH_PARAMS.stream]: stream,
    }),
};
