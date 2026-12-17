import { useQueryClient } from "@tanstack/react-query";
import { REGION_HEADER } from "@server/constants.ts";
import { CONFIG_QUERY_KEY } from "../constants.ts";
import { regionChange, selectableRegion } from "../regions.ts";
import { readStorage, writeStorage } from "../storage.ts";
import { createStore } from "../store.ts";
import { confirmLeave } from "./useLeaveGuard.ts";

const STORAGE_KEY = "localconsole:region";

const store = createStore<string | null>(selectableRegion(readStorage(STORAGE_KEY)));

export const useChosenRegion = store.use;

export const regionHeader = (): Record<string, string> => {
  const region = store.get();
  return region ? { [REGION_HEADER]: region } : {};
};

export function useSwitchRegion(serverRegion: string) {
  const queryClient = useQueryClient();

  return (region: string | null, afterSwitch?: () => void) => {
    const next = regionChange(region, store.get(), serverRegion);
    if (next === undefined) return;

    confirmLeave(() => {
      queryClient.removeQueries({
        predicate: ({ queryKey }) => queryKey[0] !== CONFIG_QUERY_KEY[0],
      });
      writeStorage(STORAGE_KEY, next ?? "");
      store.set(next);
      afterSwitch?.();
    });
  };
}
