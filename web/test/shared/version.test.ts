import { describe, expect, it } from "vitest";
import { isOlderVersion } from "../../src/shared/version.ts";

describe("isOlderVersion", () => {
  it("is false for the same or a newer version", () => {
    expect(isOlderVersion("2.6.0", "2.6.0")).toBe(false);
    expect(isOlderVersion("2.7.0", "2.6.0")).toBe(false);
    expect(isOlderVersion("2.10.0", "2.6.0")).toBe(false);
  });

  it("is true for an older version", () => {
    expect(isOlderVersion("2.4.0", "2.6.0")).toBe(true);
    expect(isOlderVersion("2.5.12", "2.6.0")).toBe(true);
  });

  it("ignores a suffix", () => {
    expect(isOlderVersion("2.4.0-compat", "2.6.0")).toBe(true);
    expect(isOlderVersion("2.6.0-compat", "2.6.0")).toBe(false);
  });

  it("is false for an empty or unknown version", () => {
    expect(isOlderVersion("", "2.6.0")).toBe(false);
    expect(isOlderVersion(undefined, "2.6.0")).toBe(false);
    expect(isOlderVersion("dev", "2.6.0")).toBe(false);
  });
});
