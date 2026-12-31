import { z } from "zod";
import type { CodeEditorProps } from "@cloudscape-design/components/code-editor";
import { createStoredStore } from "./storage.ts";

const STORAGE_KEY = "localconsole:settings:editor";

interface ThemeOption {
  value: CodeEditorProps.Theme;
  label: string;
}

// Only themes whose every color has a contrast of 3 or more on their background
export const LIGHT_EDITOR_THEMES: readonly ThemeOption[] = [
  { value: "dawn", label: "Dawn" },
  { value: "cloud_editor", label: "Cloud Editor" },
  { value: "eclipse", label: "Eclipse" },
  { value: "iplastic", label: "IPlastic" },
  { value: "textmate", label: "TextMate" },
  { value: "xcode", label: "Xcode" },
];
export const DARK_EDITOR_THEMES: readonly ThemeOption[] = [
  { value: "cloud_editor_dark", label: "Cloud Editor Dark" },
  { value: "dracula", label: "Dracula" },
  { value: "gruvbox", label: "Gruvbox" },
  { value: "monokai", label: "Monokai" },
  { value: "solarized_dark", label: "Solarized Dark" },
  { value: "tomorrow_night", label: "Tomorrow Night" },
];
export const EDITOR_TAB_SIZES = [2, 4, 8];
export const EDITOR_FONT_SIZES_PX = [12, 14, 16];

interface EditorSettings {
  lightTheme: CodeEditorProps.Theme;
  darkTheme: CodeEditorProps.Theme;
  tabSize: number;
  fontSizePx: number;
  wrapLines: boolean;
}

export const DEFAULT_EDITOR_SETTINGS: EditorSettings = {
  lightTheme: "dawn",
  darkTheme: "cloud_editor_dark",
  tabSize: 4,
  fontSizePx: 14,
  wrapLines: true,
};

const oneOf = <T>(values: readonly T[], fallback: T) =>
  z.custom<T>((value) => values.some((known) => known === value)).catch(fallback);
const themeOf = (themes: readonly ThemeOption[], fallback: CodeEditorProps.Theme) =>
  oneOf(
    themes.map(({ value }) => value),
    fallback,
  );

const editorSettingsSchema = z.object({
  lightTheme: themeOf(LIGHT_EDITOR_THEMES, DEFAULT_EDITOR_SETTINGS.lightTheme),
  darkTheme: themeOf(DARK_EDITOR_THEMES, DEFAULT_EDITOR_SETTINGS.darkTheme),
  tabSize: oneOf(EDITOR_TAB_SIZES, DEFAULT_EDITOR_SETTINGS.tabSize),
  fontSizePx: oneOf(EDITOR_FONT_SIZES_PX, DEFAULT_EDITOR_SETTINGS.fontSizePx),
  wrapLines: z.boolean().catch(DEFAULT_EDITOR_SETTINGS.wrapLines),
});

export function parseEditorSettings(raw: string | null): EditorSettings {
  try {
    return editorSettingsSchema.parse(JSON.parse(raw ?? "null"));
  } catch {
    return DEFAULT_EDITOR_SETTINGS;
  }
}

export const editorSettingsStore = createStoredStore(
  STORAGE_KEY,
  parseEditorSettings,
  JSON.stringify,
);
