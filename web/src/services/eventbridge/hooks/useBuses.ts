import { useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useInvalidatingMutation } from "@shared/hooks";
import { useEventBridgeService } from "./useEventBridgeService.ts";

export const EVENTBRIDGE_QUERY_ROOT = "eventbridge";
const busesQueryKey = [EVENTBRIDGE_QUERY_ROOT, "buses"];
export const busQueryKey = (bus: string) => [EVENTBRIDGE_QUERY_ROOT, "bus", bus];

// EventBridge changes show up in many places (target counts, linked blocks in Lambda / SQS / SNS),
// so refresh the whole group
export const EVENTBRIDGE_QUERY_KEY = [EVENTBRIDGE_QUERY_ROOT];

const startsWith = (key: QueryKey, prefix: QueryKey) =>
  prefix.every((part, index) => key[index] === part);

// Skips the deleted resource's own queries: a page or modal still open would refetch them and get 404
export function useDeleteMutation<TData, TVariables>(
  mutationFn: (variables: TVariables) => Promise<TData>,
  deletedKeys: (variables: TVariables) => QueryKey[],
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    onSuccess: (_result, variables) => {
      const deleted = deletedKeys(variables);
      return queryClient.invalidateQueries({
        queryKey: EVENTBRIDGE_QUERY_KEY,
        predicate: (query) => !deleted.some((key) => startsWith(query.queryKey, key)),
      });
    },
  });
}

export function useBuses() {
  const eventbridge = useEventBridgeService();

  return useQuery({ queryKey: busesQueryKey, queryFn: eventbridge.listBuses });
}

export function useCreateBus() {
  const eventbridge = useEventBridgeService();

  return useInvalidatingMutation(eventbridge.createBus, EVENTBRIDGE_QUERY_KEY);
}

export function useDeleteBuses() {
  const eventbridge = useEventBridgeService();

  return useDeleteMutation(eventbridge.deleteBuses, (buses) =>
    buses.map((bus) => busQueryKey(bus.name)),
  );
}

export function usePutEvent() {
  const eventbridge = useEventBridgeService();

  return useMutation({ mutationFn: eventbridge.putEvent });
}
