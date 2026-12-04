import { useEffect, useSyncExternalStore } from "react";
import { services, type ServiceDefinition } from "../registry.ts";
import { readStorage, writeStorage } from "./storage.ts";

const MAX_RECENT_SERVICES = 4;
export const RECENT_SERVICES_TITLE = "Recently visited";
const STORAGE_KEY = "localconsole:recent-services";
// The "storage" event only fires in other tabs, so the writing tab dispatches its own
const CHANGE_EVENT = "localconsole:recent-services-change";

export const serviceIdFromPath = (pathname: string, ids: readonly string[]) => {
  const segment = pathname.split("/")[1];
  return ids.find((id) => id === segment);
};

export const pushRecent = (recent: string[], id: string) =>
  [id, ...recent.filter((other) => other !== id)].slice(0, MAX_RECENT_SERVICES);

// Storage may hold junk or removed ids: skip them. No zod, as this file is in the main bundle
export function parseRecent(raw: string | null, ids: readonly string[]): string[] {
  try {
    const parsed: unknown = JSON.parse(raw ?? "[]");

    return Array.isArray(parsed) ? parsed.filter((id) => ids.includes(id)) : [];
  } catch {
    return [];
  }
}

export function matchServices<T extends { name: string; fullName: string; description: string }>(
  items: T[],
  text: string,
) {
  const query = text.trim().toLowerCase();
  const matches = (...values: string[]) =>
    values.some((value) => value.toLowerCase().includes(query));
  const byName = items.filter((item) => matches(item.name, item.fullName));

  return [
    ...byName,
    ...items.filter((item) => !byName.includes(item) && matches(item.description)),
  ];
}

const readRaw = () => readStorage(STORAGE_KEY);

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => window.removeEventListener(CHANGE_EVENT, onChange);
}

const SERVICE_IDS = services.map((service) => service.id);

export function useRecentServices(): ServiceDefinition[] {
  // A raw string snapshot compares stably, so unchanged content doesn't re-render
  const raw = useSyncExternalStore(subscribe, readRaw);

  return parseRecent(raw, SERVICE_IDS).flatMap((id) =>
    services.filter((service) => service.id === id),
  );
}

export function useRecordRecentService(pathname: string) {
  useEffect(() => {
    const id = serviceIdFromPath(pathname, SERVICE_IDS);
    if (!id) return;
    const recent = pushRecent(parseRecent(readRaw(), SERVICE_IDS), id);
    writeStorage(STORAGE_KEY, JSON.stringify(recent));
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, [pathname]);
}
