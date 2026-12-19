import { describe, expect, it } from "vitest";
import { parseGetStarted, showGetStarted } from "../../src/shared/getStarted.ts";

describe("get started box", () => {
  it("is hidden for users of an older version", () => {
    expect(showGetStarted(parseGetStarted(null, true), false)).toBe(false);
  });

  it("is not shown once hidden", () => {
    expect(showGetStarted(parseGetStarted('{"hidden":true}', false), false)).toBe(false);
  });

  it("is not shown when every step is done", () => {
    const raw = '{"copied":true,"openedResource":true}';
    expect(showGetStarted(parseGetStarted(raw, false), true)).toBe(false);
  });

  it("falls back to the default for junk", () => {
    const state = parseGetStarted("{bad", false);
    expect(state).toEqual({});
    expect(showGetStarted(state, false)).toBe(true);
  });

  it("is shown when Floci is down and nothing is done", () => {
    expect(showGetStarted(parseGetStarted(null, false), false)).toBe(true);
  });
});
