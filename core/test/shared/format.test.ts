import { afterEach, describe, expect, it } from "vitest";
import { NOT_AVAILABLE } from "#shared/constants.ts";
import {
  displayZoneLabel,
  formatBytes,
  formatDate,
  formatDateMs,
  formatDuration,
  formatTime,
  nounFor,
  pluralize,
  setDisplayTimeZone,
  timeZoneLabel,
  usedByText,
} from "#shared/utils/format.ts";

describe("formatBytes", () => {
  it("shows a dash when the size is unknown", () => {
    expect(formatBytes(undefined)).toBe("—");
  });

  it("keeps whole bytes below 1 KB", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(1023)).toBe("1023 B");
  });

  it("switches unit every 1024 with one decimal", () => {
    expect(formatBytes(1024)).toBe("1.0 KB");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(5 * 1024 * 1024)).toBe("5.0 MB");
  });

  it("stops at TB instead of running out of units", () => {
    expect(formatBytes(2 * 1024 ** 5)).toBe("2048.0 TB");
  });
});

describe("formatDate", () => {
  it("prints YYYY-MM-DD HH:mm:ss in local time", () => {
    // Built in local time so the test doesn't depend on the machine's timezone
    expect(formatDate(new Date(2026, 10, 16, 9, 5, 3))).toBe("2026-11-16 09:05:03");
  });

  it("shows a dash when there is no date", () => {
    expect(formatDate(undefined)).toBe("—");
  });
});

describe("pluralize", () => {
  it("uses the singular only for exactly one", () => {
    expect(pluralize(1, "bucket")).toBe("1 bucket");
    expect(pluralize(0, "bucket")).toBe("0 buckets");
    expect(pluralize(2, "bucket")).toBe("2 buckets");
  });

  it("accepts an irregular plural", () => {
    expect(nounFor(2, "index", "indexes")).toBe("indexes");
    expect(pluralize(3, "index", "indexes")).toBe("3 indexes");
  });
});

describe("formatDuration", () => {
  it("shows seconds alone under a minute", () => {
    expect(formatDuration(0)).toBe("0s");
    expect(formatDuration(59)).toBe("59s");
  });

  it("keeps only the two largest units", () => {
    expect(formatDuration(59 * 60 + 12)).toBe("59m 12s");
    expect(formatDuration(6 * 3600 + 30)).toBe("6h 0m");
    expect(formatDuration(3 * 86400 + 4 * 3600 + 59)).toBe("3d 4h");
  });
});

describe("usedByText", () => {
  it("lists who uses a resource the way a sentence reads", () => {
    expect(usedByText(["Query.getTodo"])).toBe("Used by Query.getTodo.");
    expect(usedByText(["A", "B"])).toBe("Used by A and B.");
    expect(usedByText(["A", "B", "C"])).toBe("Used by A, B, and C.");
    expect(usedByText([])).toBeUndefined();
  });
});

describe("timeZoneLabel", () => {
  it("names the offset from GMT", () => {
    const date = new Date("2026-01-01T00:00:00Z");

    expect(timeZoneLabel(date, "Asia/Ho_Chi_Minh")).toBe("GMT+7");
    expect(timeZoneLabel(date, "Asia/Kolkata")).toBe("GMT+5:30");
    expect(timeZoneLabel(date, "UTC")).toMatch(/^GMT(\+0)?$/);
  });
});

describe("setDisplayTimeZone", () => {
  afterEach(() => setDisplayTimeZone(undefined));

  it("prints dates and times in UTC and says so", () => {
    setDisplayTimeZone("UTC");
    expect(formatDate("2026-12-30T23:30:05.042Z")).toBe("2026-12-30 23:30:05 UTC");
    expect(formatDateMs("2026-12-30T23:30:05.042Z")).toBe("2026-12-30 23:30:05.042 UTC");
    expect(formatTime(Date.parse("2026-12-30T23:30:05Z"))).toMatch(/30.* UTC$/);
    expect(formatDate(undefined)).toBe(NOT_AVAILABLE);
    expect(displayZoneLabel()).toBe("UTC");
  });

  it("prints another zone with the offset it has on that date", () => {
    setDisplayTimeZone("America/New_York");
    expect(formatDate("2026-12-30T23:30:05Z")).toBe("2026-12-30 18:30:05 GMT-5");
    expect(formatDateMs("2026-07-01T12:30:05.042Z")).toBe("2026-07-01 08:30:05.042 GMT-4");
    expect(formatTime(Date.parse("2026-07-01T12:30:05Z"))).toMatch(/30.* GMT-4$/);
    expect(displayZoneLabel()).toBe("America/New_York");
  });

  it("doesn't fail on a date it can't read", () => {
    setDisplayTimeZone("Asia/Tokyo");
    expect(formatDate("junk")).toBe("Invalid Date");
  });

  it("goes back to local time", () => {
    setDisplayTimeZone("UTC");
    setDisplayTimeZone(undefined);
    expect(formatDateMs(new Date(2026, 10, 16, 9, 5, 3, 7))).toBe("2026-11-16 09:05:03.007");
    expect(displayZoneLabel()).toBe(timeZoneLabel());
  });
});
