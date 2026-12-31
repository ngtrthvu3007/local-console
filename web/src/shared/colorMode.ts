import { useEffect, useState } from "react";
import { applyMode, Mode } from "@cloudscape-design/global-styles";
import { readStorage, writeStorage } from "./storage.ts";
import { createStore } from "./store.ts";

export const COLOR_PREFERENCE_IDS = ["system", "light", "dark"] as const;
type ColorPreference = (typeof COLOR_PREFERENCE_IDS)[number];

export const COLOR_PREFERENCES: Record<ColorPreference, string> = {
  system: "System",
  light: "Light",
  dark: "Dark",
};

const STORAGE_KEY = "localconsole:color-mode";
const DARK_SCHEME_QUERY = "(prefers-color-scheme: dark)";

export const isColorPreference = (value: string | null): value is ColorPreference =>
  COLOR_PREFERENCE_IDS.some((id) => id === value);

export function readColorPreference(): ColorPreference {
  const stored = readStorage(STORAGE_KEY);
  return isColorPreference(stored) ? stored : "system";
}

const darkStore = createStore(false);
export const useIsDark = darkStore.use;

const systemPrefersDark = () => window.matchMedia(DARK_SCHEME_QUERY).matches;

// Call once before render (main.tsx) so the page doesn't flash light before going dark
export function applyColorPreference(preference: ColorPreference) {
  const dark = preference === "dark" || (preference === "system" && systemPrefersDark());
  applyMode(dark ? Mode.Dark : Mode.Light);
  darkStore.set(dark);
}

export function useColorPreference() {
  const [preference, setPreference] = useState(readColorPreference);

  useEffect(() => {
    applyColorPreference(preference);
    if (preference !== "system") return;
    const media = window.matchMedia(DARK_SCHEME_QUERY);
    const follow = () => applyColorPreference("system");
    media.addEventListener("change", follow);
    return () => media.removeEventListener("change", follow);
  }, [preference]);

  const change = (next: ColorPreference) => {
    writeStorage(STORAGE_KEY, next);
    setPreference(next);
  };

  return [preference, change] as const;
}
