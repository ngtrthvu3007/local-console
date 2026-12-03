import { useMutation, useQuery } from "@tanstack/react-query";
import type { StreamChange, TimeToLiveChange } from "@localconsole/core/dynamodb";
import { useInvalidatingMutation } from "@shared/hooks/useInvalidatingMutation.ts";
import { useDynamoDbService } from "./useDynamoDbService.ts";
import { tableQueryKey, useInvalidateTable } from "./useTables.ts";

const TTL = "ttl";

export function useTimeToLive(table: string) {
  const dynamodb = useDynamoDbService();

  return useQuery({
    queryKey: tableQueryKey(table, TTL),
    queryFn: () => dynamodb.getTimeToLive(table),
  });
}

export function useUpdateTimeToLive(table: string) {
  const dynamodb = useDynamoDbService();

  return useInvalidatingMutation(
    (change: TimeToLiveChange) => dynamodb.updateTimeToLive(table, change),
    tableQueryKey(table, TTL),
  );
}

export function useUpdateStream(table: string) {
  const dynamodb = useDynamoDbService();
  const invalidate = useInvalidateTable();

  return useMutation({
    mutationFn: (change: StreamChange) => dynamodb.updateStream(table, change),
    onSuccess: () => invalidate(table),
  });
}
