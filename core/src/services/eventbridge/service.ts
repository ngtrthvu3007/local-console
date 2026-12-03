import type { EventBridgeClient } from "@aws-sdk/client-eventbridge";
import type { SchedulerClient } from "@aws-sdk/client-scheduler";
import { bindClient } from "#shared/utils/bindClient.ts";
import { createBus, deleteBuses, listBuses, putEvent } from "./operations/buses.ts";
import {
  listEventSources,
  listRuleTargets,
  listS3EventRules,
  listScheduleTargets,
} from "./operations/eventSources.ts";
import {
  addTarget,
  deleteRules,
  getRule,
  listRuleRows,
  listTargets,
  putRule,
  removeTargets,
  setRulesEnabled,
  testPattern,
} from "./operations/rules.ts";
import {
  createScheduleGroup,
  deleteScheduleGroup,
  deleteSchedules,
  getSchedule,
  listScheduleGroups,
  listSchedules,
  saveSchedule,
  setSchedulesEnabled,
} from "./operations/schedules.ts";

export const createEventBridgeService = (
  events: EventBridgeClient,
  scheduler: SchedulerClient,
) => ({
  ...bindClient(events, {
    listBuses,
    createBus,
    deleteBuses,
    putEvent,
    listRuleRows,
    getRule,
    putRule,
    setRulesEnabled,
    deleteRules,
    testPattern,
    listTargets,
    addTarget,
    removeTargets,
    listRuleTargets,
    listS3EventRules,
  }),
  ...bindClient(scheduler, {
    listSchedules,
    listScheduleGroups,
    getSchedule,
    createScheduleGroup,
    deleteScheduleGroup,
    saveSchedule,
    setSchedulesEnabled,
    deleteSchedules,
    listScheduleTargets,
  }),
  listEventSources: (matches: (targetArn: string) => boolean) =>
    listEventSources(events, scheduler, matches),
});

export type EventBridgeService = ReturnType<typeof createEventBridgeService>;
