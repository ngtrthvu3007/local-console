import { useMutation, useQuery, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { useInvalidatingMutation } from "@shared/hooks/useInvalidatingMutation.ts";
import { useEventBridgeService } from "./useEventBridgeService.ts";

// Mọi query của EventBridge nằm dưới key gốc này
export const EVENTBRIDGE_QUERY_ROOT = "eventbridge";
const busesQueryKey = [EVENTBRIDGE_QUERY_ROOT, "buses"];

// Mọi thay đổi của EventBridge kéo theo nhiều nơi (số target ở danh sách rule, khối liên kết ở
// Lambda / SQS / SNS), nên làm mới cả nhóm
export const EVENTBRIDGE_QUERY_KEY = [EVENTBRIDGE_QUERY_ROOT];

const startsWith = (key: QueryKey, prefix: QueryKey) =>
  prefix.every((part, index) => key[index] === part);

// Trừ chi tiết của resource vừa xóa: trang còn mở sẽ gọi lại và nhận 404
export const invalidateExcept = (queryClient: QueryClient, deleted: QueryKey[]) =>
  queryClient.invalidateQueries({
    queryKey: [EVENTBRIDGE_QUERY_ROOT],
    predicate: (query) => !deleted.some((key) => startsWith(query.queryKey, key)),
  });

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

  return useInvalidatingMutation(eventbridge.deleteBuses, EVENTBRIDGE_QUERY_KEY);
}

export function usePutEvent() {
  const eventbridge = useEventBridgeService();

  return useMutation({ mutationFn: eventbridge.putEvent });
}
