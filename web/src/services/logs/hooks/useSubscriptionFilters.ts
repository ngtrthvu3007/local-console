import { useQuery } from "@tanstack/react-query";
import { useInvalidatingMutation } from "@shared/hooks";
import { LOGS_KEYS, LOGS_QUERY_ROOT, useLogsService } from "@shared/logs";
import type { NewSubscriptionFilter } from "@localconsole/core/logs";

const filtersKey = (group: string) => [LOGS_QUERY_ROOT, LOGS_KEYS.subscriptions, group];

export function useSubscriptionFilters(group: string) {
  const logs = useLogsService();

  return useQuery({
    queryKey: filtersKey(group),
    queryFn: () => logs.listSubscriptionFilters(group),
  });
}

export function usePutSubscriptionFilter(group: string) {
  const logs = useLogsService();

  return useInvalidatingMutation(
    (filter: NewSubscriptionFilter) => logs.putSubscriptionFilter(group, filter),
    filtersKey(group),
  );
}

export function useDeleteSubscriptionFilters(group: string) {
  const logs = useLogsService();

  return useInvalidatingMutation(
    (names: readonly string[]) => logs.deleteSubscriptionFilters(group, names),
    filtersKey(group),
  );
}
