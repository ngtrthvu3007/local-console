import { useMemo } from "react";
import { services } from "../registry.ts";
import { createStoredStore } from "./storage.ts";

export const DEFAULT_PINNED = ["s3", "lambda", "sqs", "dynamodb", "ses"];
const STORAGE_KEY = "localconsole:pinned-services";

/** Never saved or junk gives the defaults; a saved `[]` stays empty. No zod: main bundle. */
export function parsePinned(raw: string | null, ids: readonly string[]): string[] {
  try {
    const parsed: unknown = JSON.parse(raw ?? "null");

    return Array.isArray(parsed) ? parsed.filter((id) => ids.includes(id)) : DEFAULT_PINNED;
  } catch {
    return DEFAULT_PINNED;
  }
}

export const togglePinned = (pinned: string[], id: string) =>
  pinned.includes(id) ? pinned.filter((other) => other !== id) : [...pinned, id];

/** Kept pins stay in their order and new picks go last, whatever order the picker returns. */
export const keepPinOrder = (pinned: readonly string[], selected: readonly string[]) => [
  ...pinned.filter((id) => selected.includes(id)),
  ...selected.filter((id) => !pinned.includes(id)),
];

const SERVICE_IDS = services.map((service) => service.id);

const pinnedStore = createStoredStore(
  STORAGE_KEY,
  (raw) => parsePinned(raw, SERVICE_IDS),
  JSON.stringify,
);

export function usePinnedServices() {
  const ids = pinnedStore.use();
  const pinned = useMemo(
    () => ids.flatMap((id) => services.filter((service) => service.id === id)),
    [ids],
  );

  return {
    pinned,
    setPinned: pinnedStore.set,
    toggle: (id: string) => pinnedStore.set(togglePinned(pinnedStore.get(), id)),
  };
}
