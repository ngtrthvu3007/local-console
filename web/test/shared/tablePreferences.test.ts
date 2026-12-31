import { describe, expect, it } from "vitest";
import { ownPageSize, parseTablePreferences } from "../../src/shared/hooks/useTablePreferences.ts";

describe("parseTablePreferences", () => {
  it("reads a saved page size and column display", () => {
    const saved = { pageSize: 200, contentDisplay: [{ id: "note", visible: false }] };
    expect(parseTablePreferences(JSON.stringify(saved))).toEqual(saved);
  });

  it("falls back to the defaults for nothing, junk or a page size it doesn't offer", () => {
    const defaults = { contentDisplay: [] };
    for (const raw of [null, "not json", "[]", '"text"'])
      expect(parseTablePreferences(raw)).toEqual(defaults);
    expect(parseTablePreferences('{"pageSize":7,"contentDisplay":"x"}')).toEqual(defaults);
  });
});

describe("ownPageSize", () => {
  it("saves a table's own size only when it differs from Settings", () => {
    expect(ownPageSize(100, 25)).toBe(100);
    expect(ownPageSize(50, 50)).toBeUndefined();
  });
});
