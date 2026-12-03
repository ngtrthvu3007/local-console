import { useMutation, useQuery, useQueryClient, type Query } from "@tanstack/react-query";
import { LOGS_KEYS, LOGS_QUERY_ROOT } from "@shared/logs/constants.ts";
import { useInvalidatingMutation } from "@shared/hooks/useInvalidatingMutation.ts";
import { useLogsService } from "@shared/logs/useLogsService.ts";

export function useLogGroups(prefix: string) {
  const logs = useLogsService();

  return useQuery({
    queryKey: [LOGS_QUERY_ROOT, LOGS_KEYS.groups, prefix],
    queryFn: () => logs.listLogGroups(prefix),
  });
}

// Own key, separate from the list, so deleting can skip this group's query
export function useLogGroup(name: string) {
  const logs = useLogsService();

  return useQuery({
    queryKey: [LOGS_QUERY_ROOT, LOGS_KEYS.group, name],
    queryFn: () => logs.getLogGroup(name),
  });
}

export function useCreateLogGroup() {
  const logs = useLogsService();

  return useInvalidatingMutation(logs.createLogGroup, [LOGS_QUERY_ROOT]);
}

export function useDeleteLogGroups() {
  const logs = useLogsService();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: logs.deleteLogGroups,
    onSuccess: (_result, names) => {
      // Skip refetching the deleted group's queries (details, streams, filters, events): Floci returns 400
      // and the detail page flips to not found, unmounting the delete modal before it navigates back.
      // They're already stale (staleTime 0), so the next mount refetches
      const ofDeleted = (query: Query) =>
        query.queryKey[1] !== LOGS_KEYS.groups && names.includes(String(query.queryKey[2]));
      return queryClient.invalidateQueries({
        queryKey: [LOGS_QUERY_ROOT],
        predicate: (query) => !ofDeleted(query),
      });
    },
  });
}

export function usePutRetention(name: string) {
  const logs = useLogsService();

  return useInvalidatingMutation(
    (days: number | undefined) => logs.putRetention({ name, days }),
    [LOGS_QUERY_ROOT],
  );
}
