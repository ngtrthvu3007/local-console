import { TABLE_PAGE_SIZE, TABLE_PAGE_SIZE_OPTIONS } from "./constants.ts";
import { createStoredStore } from "./storage.ts";

const PAGE_SIZE_STORAGE_KEY = "localconsole:settings:page-size";

export const parsePageSize = (raw: string | null) =>
  TABLE_PAGE_SIZE_OPTIONS.find((size) => String(size) === raw) ?? TABLE_PAGE_SIZE;

export const pageSizeStore = createStoredStore(PAGE_SIZE_STORAGE_KEY, parsePageSize, String);
export const usePageSize = pageSizeStore.use;
