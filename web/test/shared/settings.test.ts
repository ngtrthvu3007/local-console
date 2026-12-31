import { describe, expect, it } from "vitest";
import { parsePageSize } from "../../src/shared/settings.ts";

describe("parsePageSize", () => {
  it("keeps an offered size and falls back to 25 for anything else", () => {
    expect(parsePageSize("200")).toBe(200);
    for (const raw of [null, "", "7", "abc", "50.0"]) expect(parsePageSize(raw)).toBe(25);
  });
});
