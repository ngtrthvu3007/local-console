import type { ServiceDefinition } from "../registry.ts";
import { SERVICE_GROUPS, type ServiceGroup } from "./constants.ts";

export type NavGroup = { group: ServiceGroup; members: ServiceDefinition[]; expanded: boolean };

export const isServiceGroup = (value: unknown): value is ServiceGroup =>
  typeof value === "string" && Object.hasOwn(SERVICE_GROUPS, value);

export const SERVICE_GROUP_IDS = Object.keys(SERVICE_GROUPS).filter(isServiceGroup);

/** A pinned current service forces no group open: its Pinned link is the active one. */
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

/** Never saved or junk gives no open group. No zod: main bundle. */
export function parseOpenGroups(raw: string | null): ServiceGroup[] {
  try {
    const parsed: unknown = JSON.parse(raw ?? "[]");

    return Array.isArray(parsed) ? parsed.filter(isServiceGroup) : [];
  } catch {
    return [];
  }
}

/** Returns the same array when nothing changes, so the caller can skip the write. */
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
