import { describe, expect, it } from "vitest";
import { DEFAULT_EDITOR_SETTINGS, parseEditorSettings } from "../../src/shared/editorSettings.ts";

describe("parseEditorSettings", () => {
  it("reads saved settings", () => {
    const saved = {
      lightTheme: "xcode",
      darkTheme: "dracula",
      tabSize: 2,
      fontSizePx: 16,
      wrapLines: false,
    };
    expect(parseEditorSettings(JSON.stringify(saved))).toEqual(saved);
  });

  it("replaces only the parts it doesn't know", () => {
    expect(parseEditorSettings('{"lightTheme":"gone","tabSize":2,"fontSizePx":99}')).toEqual({
      ...DEFAULT_EDITOR_SETTINGS,
      tabSize: 2,
    });
    for (const raw of [null, "junk", "[]", '"x"'])
      expect(parseEditorSettings(raw)).toEqual(DEFAULT_EDITOR_SETTINGS);
  });
});
