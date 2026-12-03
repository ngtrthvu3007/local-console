import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { SaveScheduleInput, ScheduleRow } from "@localconsole/core/eventbridge";
import { useInvalidatingMutation } from "@shared/hooks/useInvalidatingMutation.ts";
import { EVENTBRIDGE_QUERY_KEY, EVENTBRIDGE_QUERY_ROOT, invalidateExcept } from "./useBuses.ts";
import { useEventBridgeService } from "./useEventBridgeService.ts";

const SCHEDULER_ROOT = [EVENTBRIDGE_QUERY_ROOT, "scheduler"];
const scheduleListKey = (group?: string) => [...SCHEDULER_ROOT, "list", group ?? ""];
const scheduleKey = (group: string, name: string) => [...SCHEDULER_ROOT, "schedule", group, name];
const groupsKey = [...SCHEDULER_ROOT, "groups"];

export function useSchedules(group?: string) {
  const eventbridge = useEventBridgeService();

  return useQuery({
    queryKey: scheduleListKey(group),
    queryFn: () => eventbridge.listSchedules(group),
  });
}

export function useScheduleGroups() {
  const eventbridge = useEventBridgeService();

  return useQuery({ queryKey: groupsKey, queryFn: eventbridge.listScheduleGroups });
}

export function useSchedule(group: string, name: string) {
  const eventbridge = useEventBridgeService();

  return useQuery({
    queryKey: scheduleKey(group, name),
    queryFn: () => eventbridge.getSchedule(group, name),
    retry: false,
    // Trang tạo chưa có tên để hỏi
    enabled: Boolean(name),
  });
}

export function useCreateGroup() {
  const eventbridge = useEventBridgeService();

  return useInvalidatingMutation(eventbridge.createScheduleGroup, EVENTBRIDGE_QUERY_KEY);
}

export function useDeleteGroup() {
  const eventbridge = useEventBridgeService();

  return useInvalidatingMutation(eventbridge.deleteScheduleGroup, EVENTBRIDGE_QUERY_KEY);
}

export function useSaveSchedule(editing: boolean) {
  const eventbridge = useEventBridgeService();

  return useInvalidatingMutation(
    (input: SaveScheduleInput) => eventbridge.saveSchedule(input, editing),
    EVENTBRIDGE_QUERY_KEY,
  );
}

export function useSetSchedulesEnabled() {
  const eventbridge = useEventBridgeService();

  return useInvalidatingMutation(
    ({ rows, enabled }: { rows: readonly ScheduleRow[]; enabled: boolean }) =>
      eventbridge.setSchedulesEnabled(rows, enabled),
    EVENTBRIDGE_QUERY_KEY,
  );
}

export function useDeleteSchedules() {
  const eventbridge = useEventBridgeService();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: eventbridge.deleteSchedules,
    onSuccess: (_result, rows) =>
      invalidateExcept(
        queryClient,
        rows.map((row) => scheduleKey(row.group, row.name)),
      ),
  });
}
