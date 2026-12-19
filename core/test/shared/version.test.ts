import { describe, expect, it } from "vitest";
import {
  BASE_FLOCI_VERSION,
  TESTED_FLOCI_VERSION,
  flociVersionOf,
  isFlociNoteShown,
  isNewerFlociVersion,
  isOlderFlociVersion,
  staticFlociNoteText,
} from "#shared/floci/version.ts";

const NOTE = { text: "Floci doesn't email a code at this step.", fixedIn: "2.7.0" };

describe("flociVersionOf", () => {
  it("keeps the leading X.Y.Z and drops a suffix", () => {
    expect(flociVersionOf("2.6.0-compat")).toBe("2.6.0");
  });

  it("falls back to the tested version when unreadable", () => {
    expect(flociVersionOf(undefined)).toBe(TESTED_FLOCI_VERSION);
    expect(flociVersionOf("")).toBe(TESTED_FLOCI_VERSION);
    expect(flociVersionOf("dev")).toBe(TESTED_FLOCI_VERSION);
  });
});

describe("isOlderFlociVersion", () => {
  it("is false for the same or a newer version", () => {
    expect(isOlderFlociVersion("2.6.0", BASE_FLOCI_VERSION)).toBe(false);
    expect(isOlderFlociVersion("2.7.0", BASE_FLOCI_VERSION)).toBe(false);
    expect(isOlderFlociVersion("2.10.0", BASE_FLOCI_VERSION)).toBe(false);
  });

  it("is true for an older version", () => {
    expect(isOlderFlociVersion("2.4.0", BASE_FLOCI_VERSION)).toBe(true);
    expect(isOlderFlociVersion("2.5.12", BASE_FLOCI_VERSION)).toBe(true);
  });

  it("ignores a suffix", () => {
    expect(isOlderFlociVersion("2.4.0-compat", BASE_FLOCI_VERSION)).toBe(true);
    expect(isOlderFlociVersion("2.6.0-compat", BASE_FLOCI_VERSION)).toBe(false);
  });

  it("treats an unreadable version as the tested one", () => {
    expect(isOlderFlociVersion(undefined, BASE_FLOCI_VERSION)).toBe(false);
    expect(isOlderFlociVersion("dev", BASE_FLOCI_VERSION)).toBe(false);
  });
});

describe("isNewerFlociVersion", () => {
  it("is true for a version newer than the tested one", () => {
    expect(isNewerFlociVersion("2.8.0", TESTED_FLOCI_VERSION)).toBe(true);
    expect(isNewerFlociVersion("2.10.0", "2.9.0")).toBe(true);
  });

  it("is false for the same or an older version", () => {
    expect(isNewerFlociVersion("2.7.0", TESTED_FLOCI_VERSION)).toBe(false);
    expect(isNewerFlociVersion("2.6.0", TESTED_FLOCI_VERSION)).toBe(false);
  });

  it("treats an unreadable version as the tested one", () => {
    expect(isNewerFlociVersion(undefined, TESTED_FLOCI_VERSION)).toBe(false);
  });
});

describe("isFlociNoteShown", () => {
  it("shows the note on a version older than the fix", () => {
    expect(isFlociNoteShown(NOTE, "2.6.0")).toBe(true);
    expect(isFlociNoteShown(NOTE, "2.6.0-compat")).toBe(true);
  });

  it("hides the note from the fix on", () => {
    expect(isFlociNoteShown(NOTE, "2.7.0")).toBe(false);
    expect(isFlociNoteShown(NOTE, "2.8.0")).toBe(false);
  });

  it("hides the note when the version is unreadable", () => {
    expect(isFlociNoteShown(NOTE, undefined)).toBe(false);
    expect(isFlociNoteShown(NOTE, "dev")).toBe(false);
  });
});

describe("staticFlociNoteText", () => {
  it("names the versions the note applies to", () => {
    expect(staticFlociNoteText(NOTE)).toBe("Floci before 2.7.0 doesn't email a code at this step.");
  });
});
