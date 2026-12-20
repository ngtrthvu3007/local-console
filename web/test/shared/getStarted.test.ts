import { describe, expect, it } from "vitest";
import { parseGetStarted, showGetStarted } from "../../src/shared/getStarted.ts";

describe("get started box", () => {
  it("is hidden for users of an older version", () => {
    expect(showGetStarted(parseGetStarted(null, true), true)).toBe(false);
  });

  it("lets a saved state win over the old key", () => {
    expect(showGetStarted(parseGetStarted("{}", true), true)).toBe(true);
  });

  it("is not shown once hidden", () => {
    expect(showGetStarted(parseGetStarted('{"hidden":true}', false), true)).toBe(false);
  });

  it("stays shown when only copied", () => {
    expect(showGetStarted({ copied: true }, true)).toBe(true);
  });

  it("falls back to the default for junk", () => {
    const state = parseGetStarted("{bad", false);
    expect(state).toEqual({});
    expect(showGetStarted(state, true)).toBe(true);
  });

  it("is shown when nothing is done", () => {
    expect(showGetStarted(parseGetStarted(null, false), true)).toBe(true);
  });

  it("is not shown when all steps are done", () => {
    expect(showGetStarted({ copied: true, openedResource: true }, true)).toBe(false);
  });

  it("is shown when Floci is not running", () => {
    expect(showGetStarted({ copied: true, openedResource: true }, false)).toBe(true);
  });

  it("keeps openedResource when parsing", () => {
    expect(parseGetStarted('{"openedResource":true}', false)).toEqual({ openedResource: true });
  });
});
