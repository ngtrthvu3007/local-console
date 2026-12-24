import { useEffect, useMemo, useRef } from "react";
import type { BreadcrumbGroupProps } from "@cloudscape-design/components/breadcrumb-group";
import { SERVICE_IDS, services, type ServiceDefinition } from "../registry.ts";
import { useConfig } from "./hooks/useConfig.ts";
import { useChosenRegion } from "./hooks/useRegion.ts";
import { serviceIdFromPath } from "./navGroups.ts";
import { markOpenedResource } from "./getStarted.ts";
import { createStoredStore, parseStoredList } from "./storage.ts";
import { DETAIL_SEPARATOR } from "@localconsole/core/shared";

export type RecentPage = {
  path: string;
  title: string;
  context: string;
  parents: string[];
  serviceId: string;
  region: string;
  visitedAt: number;
};

const STORAGE_KEY = "localconsole:recent-pages";
const RECENT_PAGES_KEPT = 20;
const RECENT_PAGES_SHOWN = 6;
const FORM_SEGMENTS = ["create", "edit", "upload", "launch", "run-task"];
const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const HOURS_PER_DAY = 24;

export const isFormPath = (pathname: string) =>
  pathname.split("/").some((segment) => FORM_SEGMENTS.includes(segment));

// Some pages keep the resource name in the query, and add params of their own (tab, step)
const isAtLocation = (path: string, pathname: string, search: string) => {
  const [pathPart, query] = path.split("?");
  const current = new URLSearchParams(search);

  return (
    pathPart === pathname &&
    [...new URLSearchParams(query)].every(([key, value]) => current.get(key) === value)
  );
};

export function pageFromCrumbs(
  pathname: string,
  search: string,
  crumbs: { text: string; href?: string }[],
  service: ServiceDefinition,
  region: string,
  now: number,
): RecentPage | undefined {
  const last = crumbs.at(-1);
  if (!last?.href || !last.text || isFormPath(pathname)) return undefined;
  if (!isAtLocation(last.href, pathname, search)) return undefined;
  const earlier = crumbs.slice(0, -1);

  return {
    path: last.href,
    title: last.text,
    context: [service.name, ...earlier.slice(1).map((crumb) => crumb.text)].join(DETAIL_SEPARATOR),
    parents: earlier.flatMap((crumb) => (crumb.href ? [crumb.href] : [])),
    serviceId: service.id,
    region,
    visitedAt: now,
  };
}

export const pushRecentPage = (list: RecentPage[], page: RecentPage) =>
  [page, ...list.filter((other) => other.region !== page.region || other.path !== page.path)].slice(
    0,
    RECENT_PAGES_KEPT,
  );

// Parents stay saved: a missing detail page is removed later and its list page must show again
export const withoutParents = (list: RecentPage[]) =>
  list.filter(
    (page, index) =>
      !list
        .slice(0, index)
        .some((newer) => newer.region === page.region && newer.parents.includes(page.path)),
  );

export const withoutLocation = (list: RecentPage[], pathname: string, search: string) =>
  list.filter((other) => !isAtLocation(other.path, pathname, search));

const isRecentPage = (value: unknown, ids: readonly string[]): value is RecentPage => {
  if (typeof value !== "object" || value === null) return false;
  const page = value as Record<string, unknown>;

  return (
    typeof page.path === "string" &&
    typeof page.title === "string" &&
    typeof page.context === "string" &&
    Array.isArray(page.parents) &&
    typeof page.region === "string" &&
    typeof page.visitedAt === "number" &&
    typeof page.serviceId === "string" &&
    ids.includes(page.serviceId)
  );
};

export const parseRecentPages = (raw: string | null, ids: readonly string[]) =>
  parseStoredList(raw, (page): page is RecentPage => isRecentPage(page, ids));

const recentStore = createStoredStore(
  STORAGE_KEY,
  (raw) => parseRecentPages(raw, SERVICE_IDS),
  JSON.stringify,
);

export const clearRecentPages = () => recentStore.set([]);

let missingLocation: string | undefined;

// NotFound effects can run before the recorder, which would add the page back
export function forgetMissingPage(pathname: string, search: string) {
  missingLocation = pathname + search;
  recentStore.set(withoutLocation(recentStore.get(), pathname, search));
}

export function useRecentPages(): RecentPage[] {
  const chosenRegion = useChosenRegion();
  const config = useConfig().data;
  const region = chosenRegion ?? config?.region;
  const list = recentStore.use();

  return useMemo(
    () =>
      region
        ? withoutParents(list.filter((page) => page.region === region)).slice(0, RECENT_PAGES_SHOWN)
        : [],
    [list, region],
  );
}

export function useRecordRecentPage(
  pathname: string,
  search: string,
  crumbs: BreadcrumbGroupProps.Item[],
  region: string | undefined,
) {
  const lastLocation = useRef(pathname + search);

  useEffect(() => {
    const location = pathname + search;
    if (lastLocation.current !== location) {
      lastLocation.current = location;
      missingLocation = undefined;
    }
    const id = serviceIdFromPath(pathname, SERVICE_IDS);
    const service = services.find((candidate) => candidate.id === id);
    if (!service || !region || missingLocation === location) return;
    const page = pageFromCrumbs(pathname, search, crumbs, service, region, Date.now());
    if (!page) return;
    if (!service.navigation.some((link) => link.href === pathname)) markOpenedResource();
    recentStore.set(pushRecentPage(recentStore.get(), page));
  }, [pathname, search, crumbs, region]);
}

const MINUTE_UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["day", MINUTES_PER_HOUR * HOURS_PER_DAY],
  ["hour", MINUTES_PER_HOUR],
  ["minute", 1],
];
const relativeTime = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

export function timeAgo(visitedAt: number, now: number) {
  const minutes = Math.round((visitedAt - now) / MS_PER_MINUTE);
  const [unit, size] = MINUTE_UNITS.find(([, size]) => Math.abs(minutes) >= size) ?? ["minute", 1];

  return relativeTime.format(Math.round(minutes / size), unit);
}
