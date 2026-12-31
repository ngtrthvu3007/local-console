import { describe, expect, it } from "vitest";
import {
  BASE_FLOCI_VERSION,
  TESTED_FLOCI_VERSION,
  flociVersionSupportText,
  isFlociNoteShown,
  isNewerFlociVersion,
  isOlderFlociVersion,
  staticFlociNoteText,
} from "#shared/floci/version.ts";

const NOTE = { text: "Floci doesn't email a code at this step.", fixedIn: "2.7.0" };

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
    expect(isNewerFlociVersion("2.9.0", TESTED_FLOCI_VERSION)).toBe(true);
    expect(isNewerFlociVersion("2.10.0", "2.9.0")).toBe(true);
  });

  it("is false for the same or an older version", () => {
    expect(isNewerFlociVersion("2.8.0", TESTED_FLOCI_VERSION)).toBe(false);
    expect(isNewerFlociVersion("2.7.0", TESTED_FLOCI_VERSION)).toBe(false);
    expect(isNewerFlociVersion("2.6.0", TESTED_FLOCI_VERSION)).toBe(false);
  });

  it("waits for the version before warning", () => {
    expect(isNewerFlociVersion(undefined, TESTED_FLOCI_VERSION)).toBe(false);
    expect(isNewerFlociVersion("", TESTED_FLOCI_VERSION)).toBe(false);
  });

  it("counts a build without a release number as untested", () => {
    expect(isNewerFlociVersion("nightly-12072026", TESTED_FLOCI_VERSION)).toBe(true);
    expect(isNewerFlociVersion("latest", TESTED_FLOCI_VERSION)).toBe(true);
    expect(isOlderFlociVersion("nightly-12072026", BASE_FLOCI_VERSION)).toBe(false);
  });

  it("still reads a suffixed release by its number", () => {
    expect(isNewerFlociVersion("2.8.0-compat", TESTED_FLOCI_VERSION)).toBe(false);
    expect(isFlociNoteShown(NOTE, "2.7.0-compat")).toBe(false);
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

  it("hides the note until the version is known", () => {
    expect(isFlociNoteShown(NOTE, undefined)).toBe(false);
    expect(isFlociNoteShown(NOTE, "")).toBe(false);
  });

  it("shows the note on a build without a release number", () => {
    expect(isFlociNoteShown(NOTE, "nightly-12072026")).toBe(true);
    expect(isFlociNoteShown(NOTE, "dev")).toBe(true);
  });
});

describe("staticFlociNoteText", () => {
  it("names the versions the note applies to", () => {
    expect(staticFlociNoteText(NOTE)).toBe("Floci before 2.7.0 doesn't email a code at this step.");
  });
});

describe("flociVersionSupportText", () => {
  it("names the supported versions and the running one", () => {
    expect(flociVersionSupportText("2.6.0")).toBe(
      `This console supports Floci ${BASE_FLOCI_VERSION} and newer, tested with ${TESTED_FLOCI_VERSION}. You run 2.6.0.`,
    );
  });

  it("leaves out the running version while it is unknown", () => {
    expect(flociVersionSupportText(undefined)).toBe(
      `This console supports Floci ${BASE_FLOCI_VERSION} and newer, tested with ${TESTED_FLOCI_VERSION}.`,
    );
  });
});
