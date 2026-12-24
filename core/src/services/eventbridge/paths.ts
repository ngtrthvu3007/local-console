import { fillPath, servicePath, withQuery } from "#shared/utils/paths.ts";
import { DEFAULT_BUS_NAME } from "./constants.ts";

export const EVENTBRIDGE_SERVICE_ID = "eventbridge";

export const RULE_TABS = { targets: "targets", details: "details" } as const;

export const SEARCH_PARAMS = { bus: "bus", group: "group" } as const;

export const EVENTBRIDGE_ROUTE_PATTERNS = {
  buses: "buses",
  rules: "rules",
  createRule: "rules/create",
  rule: "rules/:bus/:rule",
  editRule: "rules/:bus/:rule/edit",
  createTarget: "rules/:bus/:rule/targets/create",
  editTarget: "rules/:bus/:rule/targets/:target/edit",
  schedules: "schedules",
  createSchedule: "schedules/create",
  schedule: "schedules/:group/:name",
  editSchedule: "schedules/:group/:name/edit",
} as const;

const fullPath = servicePath(EVENTBRIDGE_SERVICE_ID);

const withBus = (pattern: string, bus?: string) =>
  withQuery(fullPath(pattern), { [SEARCH_PARAMS.bus]: bus === DEFAULT_BUS_NAME ? undefined : bus });

const withGroup = (pattern: string, group?: string) =>
  withQuery(fullPath(pattern), { [SEARCH_PARAMS.group]: group });

export const eventbridgeRoutes = {
  buses: fullPath(EVENTBRIDGE_ROUTE_PATTERNS.buses),
  rules: (bus?: string) => withBus(EVENTBRIDGE_ROUTE_PATTERNS.rules, bus),
  createRule: (bus?: string) => withBus(EVENTBRIDGE_ROUTE_PATTERNS.createRule, bus),
  rule: (bus: string, rule: string) =>
    fillPath(fullPath(EVENTBRIDGE_ROUTE_PATTERNS.rule), { bus, rule }),
  editRule: (bus: string, rule: string) =>
    fillPath(fullPath(EVENTBRIDGE_ROUTE_PATTERNS.editRule), { bus, rule }),
  createTarget: (bus: string, rule: string) =>
    fillPath(fullPath(EVENTBRIDGE_ROUTE_PATTERNS.createTarget), { bus, rule }),
  editTarget: (bus: string, rule: string, target: string) =>
    fillPath(fullPath(EVENTBRIDGE_ROUTE_PATTERNS.editTarget), { bus, rule, target }),
  schedules: (group?: string) => withGroup(EVENTBRIDGE_ROUTE_PATTERNS.schedules, group),
  createSchedule: (group?: string) => withGroup(EVENTBRIDGE_ROUTE_PATTERNS.createSchedule, group),
  schedule: (group: string, name: string) =>
    fillPath(fullPath(EVENTBRIDGE_ROUTE_PATTERNS.schedule), { group, name }),
  editSchedule: (group: string, name: string) =>
    fillPath(fullPath(EVENTBRIDGE_ROUTE_PATTERNS.editSchedule), { group, name }),
};
