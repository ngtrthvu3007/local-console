import { describe, expect, it } from "vitest";
import { parsePageSize, parseSwitch } from "../../src/shared/settings.ts";

describe("parsePageSize", () => {
  it("keeps an offered size and falls back to 25 for anything else", () => {
    expect(parsePageSize("200")).toBe(200);
    for (const raw of [null, "", "7", "abc", "50.0"]) expect(parsePageSize(raw)).toBe(25);
  });
});

describe("parseSwitch", () => {
  it("is on only when saved as on", () => {
    expect(parseSwitch("true")).toBe(true);
    for (const raw of [null, "", "false", "1", "junk"]) expect(parseSwitch(raw)).toBe(false);
  });
});
