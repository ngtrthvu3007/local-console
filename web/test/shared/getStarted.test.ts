import { describe, expect, it } from "vitest";
import { parseGetStarted, showGetStarted } from "../../src/shared/getStarted.ts";

describe("get started box", () => {
  it("is hidden for users of an older version", () => {
    expect(showGetStarted(parseGetStarted(null, true))).toBe(false);
  });

  it("is not shown once hidden", () => {
    expect(showGetStarted(parseGetStarted('{"hidden":true}', false))).toBe(false);
  });

  it("stays shown when only copied", () => {
    expect(showGetStarted({ copied: true })).toBe(true);
  });

  it("falls back to the default for junk", () => {
    const state = parseGetStarted("{bad", false);
    expect(state).toEqual({});
    expect(showGetStarted(state)).toBe(true);
  });

  it("is shown when nothing is done", () => {
    expect(showGetStarted(parseGetStarted(null, false))).toBe(true);
  });
});
