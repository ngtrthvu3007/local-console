import { useEffect, useMemo, useRef } from "react";
import type { BreadcrumbGroupProps } from "@cloudscape-design/components/breadcrumb-group";
import { services, type ServiceDefinition } from "../registry.ts";
import { useConfig } from "./hooks/useConfig.ts";
import { useChosenRegion } from "./hooks/useRegion.ts";
import { serviceIdFromPath } from "./navGroups.ts";
import { markOpenedResource } from "./getStarted.ts";
import { createStoredStore } from "./storage.ts";

export type RecentPage = {
  path: string;
  title: string;
  context: string;
  serviceId: string;
  region: string;
  visitedAt: number;
};

const STORAGE_KEY = "localconsole:recent-pages";
const RECENT_PAGES_KEPT = 20;
export const RECENT_PAGES_SHOWN = 6;
const FORM_SEGMENTS = ["create", "edit", "upload"];
const CONTEXT_SEPARATOR = " · ";
const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const HOURS_PER_DAY = 24;
const SERVICE_IDS = services.map((service) => service.id);

export const isFormPath = (pathname: string) =>
  pathname.split("/").some((segment) => FORM_SEGMENTS.includes(segment));

export function pageFromCrumbs(
  pathname: string,
  crumbs: { text: string; href?: string }[],
  service: ServiceDefinition,
  region: string,
  now: number,
): RecentPage | undefined {
  const last = crumbs.at(-1);
  if (!last || last.href !== pathname || isFormPath(pathname)) return undefined;
  const middle = crumbs.slice(1, -1).map((crumb) => crumb.text);

  return {
    path: pathname,
    title: last.text,
    context: [service.name, ...middle].join(CONTEXT_SEPARATOR),
    serviceId: service.id,
    region,
    visitedAt: now,
  };
}

export const pushRecentPage = (list: RecentPage[], page: RecentPage) =>
  [
    page,
    ...list.filter((other) => other.region !== page.region || other.path !== page.path),
  ].slice(0, RECENT_PAGES_KEPT);

/** Parents stay saved: a missing detail page is removed later and its list page must show again. */
export const withoutParents = (list: RecentPage[]) =>
  list.filter(
    (page, index) =>
      !list
        .slice(0, index)
        .some((newer) => newer.region === page.region && newer.path.startsWith(`${page.path}/`)),
  );

export const withoutPath = (list: RecentPage[], path: string) =>
  list.filter((other) => other.path !== path);

const isRecentPage = (value: unknown, ids: readonly string[]): value is RecentPage => {
  if (typeof value !== "object" || value === null) return false;
  const page = value as Record<string, unknown>;

  return (
    typeof page.path === "string" &&
    typeof page.title === "string" &&
    typeof page.context === "string" &&
    typeof page.region === "string" &&
    typeof page.visitedAt === "number" &&
    typeof page.serviceId === "string" &&
    ids.includes(page.serviceId)
  );
};

/** Junk or removed service ids are skipped. No zod: main bundle. */
export function parseRecentPages(raw: string | null, ids: readonly string[]): RecentPage[] {
  try {
    const parsed: unknown = JSON.parse(raw ?? "[]");

    return Array.isArray(parsed) ? parsed.filter((page) => isRecentPage(page, ids)) : [];
  } catch {
    return [];
  }
}

const recentStore = createStoredStore(
  STORAGE_KEY,
  (raw) => parseRecentPages(raw, SERVICE_IDS),
  JSON.stringify,
);

export const clearRecentPages = () => recentStore.set([]);

let missingPath: string | undefined;

/** NotFound effects can run before the recorder, which would add the path back. */
export function forgetMissingPage(path: string) {
  missingPath = path;
  recentStore.set(withoutPath(recentStore.get(), path));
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
  crumbs: BreadcrumbGroupProps.Item[],
  region: string | undefined,
) {
  const lastPathname = useRef(pathname);

  useEffect(() => {
    if (lastPathname.current !== pathname) {
      lastPathname.current = pathname;
      missingPath = undefined;
    }
    const id = serviceIdFromPath(pathname, SERVICE_IDS);
    const service = services.find((candidate) => candidate.id === id);
    if (!service || !region || missingPath === pathname) return;
    const page = pageFromCrumbs(pathname, crumbs, service, region, Date.now());
    if (!page) return;
    if (!service.navigation.some((link) => link.href === pathname)) markOpenedResource();
    recentStore.set(pushRecentPage(recentStore.get(), page));
  }, [pathname, crumbs, region]);
}

const MINUTE_UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["day", MINUTES_PER_HOUR * HOURS_PER_DAY],
  ["hour", MINUTES_PER_HOUR],
  ["minute", 1],
];
const relativeTime = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

export function timeAgo(visitedAt: number, now: number) {
  const minutes = Math.round((visitedAt - now) / MS_PER_MINUTE);
  const [unit, size] = MINUTE_UNITS.find(([, size]) => Math.abs(minutes) >= size) ?? [
    "minute",
    1,
  ];

  return relativeTime.format(Math.round(minutes / size), unit);
}
