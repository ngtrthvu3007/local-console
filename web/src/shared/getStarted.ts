import { createStoredStore, readStorage } from "./storage.ts";

export type GetStartedState = { copied?: true; openedResource?: true; hidden?: true };

const STORAGE_KEY = "localconsole:get-started";
const OLD_RECENT_KEY = "localconsole:recent-services";

/** Older versions already know the console, so the box stays hidden for them until they save a state. No zod: main bundle. */
export function parseGetStarted(raw: string | null, hasOldRecent: boolean): GetStartedState {
  if (hasOldRecent && raw === null) return { hidden: true };
  try {
    const parsed: unknown = JSON.parse(raw ?? "{}");
    if (typeof parsed !== "object" || parsed === null) return {};
    const state = parsed as Record<string, unknown>;

    return {
      ...(state.copied === true && { copied: true as const }),
      ...(state.openedResource === true && { openedResource: true as const }),
      ...(state.hidden === true && { hidden: true as const }),
    };
  } catch {
    return {};
  }
}

export const showGetStarted = (state: GetStartedState, flociRunning: boolean) =>
  !state.hidden && !(flociRunning && state.copied && state.openedResource);

const store = createStoredStore(
  STORAGE_KEY,
  (raw) => parseGetStarted(raw, readStorage(OLD_RECENT_KEY) !== null),
  JSON.stringify,
);

export const useGetStarted = store.use;
export const hideGetStarted = () => {
  if (!store.get().hidden) store.set({ ...store.get(), hidden: true });
};
export const markCopied = () => {
  if (!store.get().copied) store.set({ ...store.get(), copied: true });
};
export const markOpenedResource = () => {
  if (!store.get().openedResource) store.set({ ...store.get(), openedResource: true });
};
export const showGetStartedAgain = () => store.set({});
