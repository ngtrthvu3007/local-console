import { useState } from "react";
import { setDisplayTimeZone, timeZoneLabel } from "@localconsole/core/shared";
import { TABLE_PAGE_SIZE, TABLE_PAGE_SIZE_OPTIONS } from "./constants.ts";
import { createStoredStore } from "./storage.ts";

const PAGE_SIZE_STORAGE_KEY = "localconsole:settings:page-size";
const AUTO_REFRESH_STORAGE_KEY = "localconsole:settings:auto-refresh";
const TIME_ZONE_STORAGE_KEY = "localconsole:settings:time-zone";

export const parsePageSize = (raw: string | null) =>
  TABLE_PAGE_SIZE_OPTIONS.find((size) => String(size) === raw) ?? TABLE_PAGE_SIZE;

export const pageSizeStore = createStoredStore(PAGE_SIZE_STORAGE_KEY, parsePageSize, String);
export const usePageSize = pageSizeStore.use;

export const parseSwitch = (raw: string | null) => raw === String(true);

export const autoRefreshStore = createStoredStore(AUTO_REFRESH_STORAGE_KEY, parseSwitch, String);
// Read once, when the page opens: the toggle on a page must not change the setting
export const useAutoRefresh = () => useState(autoRefreshStore.get);

// Empty is the computer's own time zone
export const parseTimeZone = (raw: string | null) => {
  if (!raw) return "";
  try {
    Intl.DateTimeFormat(undefined, { timeZone: raw });
    return raw;
  } catch {
    return "";
  }
};

export const timeZoneOption = (name: string) => ({
  value: name,
  label: `${name.replaceAll("_", " ")} (${timeZoneLabel(undefined, name)})`,
});

export const timeZoneStore = createStoredStore(TIME_ZONE_STORAGE_KEY, parseTimeZone, String);
export const applyTimeZone = () => setDisplayTimeZone(timeZoneStore.get());
