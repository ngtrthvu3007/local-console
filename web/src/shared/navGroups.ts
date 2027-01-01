import { matchPath } from "react-router";
import type { ServiceDefinition } from "../registry.ts";
import { PAGES_WITHOUT_FLOCI, SERVICE_GROUPS, type ServiceGroup } from "./constants.ts";
import { parseStoredList } from "./storage.ts";

export type NavGroup = { group: ServiceGroup; members: ServiceDefinition[]; expanded: boolean };

const isServiceGroup = (value: unknown): value is ServiceGroup =>
  typeof value === "string" && Object.hasOwn(SERVICE_GROUPS, value);

export const SERVICE_GROUP_IDS = Object.keys(SERVICE_GROUPS).filter(isServiceGroup);

// A pinned current service forces no group open: its Pinned link is the active one
export function navGroups(
  services: readonly ServiceDefinition[],
  pinnedIds: readonly string[],
  openGroups: readonly ServiceGroup[],
  activeServiceId?: string,
): NavGroup[] {
  return SERVICE_GROUP_IDS.map((group) => {
    const members = services.filter(
      (service) => service.group === group && !pinnedIds.includes(service.id),
    );
    const holdsActive = members.some((service) => service.id === activeServiceId);

    return { group, members, expanded: openGroups.includes(group) || holdsActive };
  }).filter(({ members }) => members.length > 0);
}

export const parseOpenGroups = (raw: string | null) => parseStoredList(raw, isServiceGroup);

// Returns the same array when nothing changes, so the caller can skip the write
export function toggleOpenGroup(
  open: ServiceGroup[],
  group: ServiceGroup,
  expanded: boolean,
): ServiceGroup[] {
  if (open.includes(group) === expanded) return open;

  return expanded ? [...open, group] : open.filter((other) => other !== group);
}

export const serviceIdFromPath = (pathname: string, ids: readonly string[]) => {
  const segment = pathname.split("/")[1];
  return ids.find((id) => id === segment);
};

// matchPath, so a trailing slash or upper case counts as the same page, like in the router
export const worksWithoutFloci = (pathname: string) =>
  PAGES_WITHOUT_FLOCI.some((path) => matchPath(path, pathname));
