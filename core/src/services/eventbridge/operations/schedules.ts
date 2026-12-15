import {
  paginateListScheduleGroups,
  paginateListSchedules,
  CreateScheduleCommand,
  CreateScheduleGroupCommand,
  DeleteScheduleCommand,
  DeleteScheduleGroupCommand,
  GetScheduleCommand,
  UpdateScheduleCommand,
  type CreateScheduleCommandInput,
  type SchedulerClient,
} from "@aws-sdk/client-scheduler";
import { collectPages } from "#shared/aws/pagination.ts";
import { runEach } from "#shared/utils/bulk.ts";
import { SCHEDULE_STATES } from "#services/eventbridge/constants.ts";
import { toScheduleRow, toUpdateInput, type ScheduleRow } from "#services/eventbridge/schedules.ts";

type ScheduleKey = Pick<ScheduleRow, "group" | "name">;

export type SaveScheduleInput = Omit<CreateScheduleCommandInput, "ClientToken">;

export const listSchedules = async (scheduler: SchedulerClient, group?: string) =>
  (
    await collectPages(
      paginateListSchedules({ client: scheduler }, { GroupName: group }),
      (page) => page.Schedules,
    )
  ).map(toScheduleRow);

export const listScheduleGroups = async (scheduler: SchedulerClient) =>
  (
    await collectPages(
      paginateListScheduleGroups({ client: scheduler }, {}),
      (page) => page.ScheduleGroups,
    )
  ).map((group) => group.Name ?? "");

export const getSchedule = (scheduler: SchedulerClient, group: string, name: string) =>
  scheduler.send(new GetScheduleCommand({ GroupName: group, Name: name }));

export const createScheduleGroup = (scheduler: SchedulerClient, name: string) =>
  scheduler.send(new CreateScheduleGroupCommand({ Name: name }));

// Deleting a group also deletes its schedules (Floci matches AWS)
export const deleteScheduleGroup = (scheduler: SchedulerClient, name: string) =>
  scheduler.send(new DeleteScheduleGroupCommand({ Name: name }));

// UpdateSchedule overwrites the whole schedule, so the input is already merged with the current data
export const saveSchedule = (
  scheduler: SchedulerClient,
  input: SaveScheduleInput,
  editing: boolean,
) => scheduler.send(editing ? new UpdateScheduleCommand(input) : new CreateScheduleCommand(input));

// The API has no enable / disable call: re-read the schedule and write it with the new State
export const setSchedulesEnabled = (
  scheduler: SchedulerClient,
  rows: readonly ScheduleKey[],
  enabled: boolean,
) =>
  runEach(
    rows,
    (row) => row.name,
    async (row) => {
      const current = await getSchedule(scheduler, row.group, row.name);
      await scheduler.send(
        new UpdateScheduleCommand(
          toUpdateInput(current, {
            State: enabled ? SCHEDULE_STATES.enabled : SCHEDULE_STATES.disabled,
          }),
        ),
      );
    },
  );

export const deleteSchedules = (scheduler: SchedulerClient, rows: readonly ScheduleKey[]) =>
  runEach(
    rows,
    (row) => row.name,
    (row) => scheduler.send(new DeleteScheduleCommand({ GroupName: row.group, Name: row.name })),
  );
