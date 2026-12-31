import { afterEach, describe, expect, it } from "vitest";
import { formatDate } from "@localconsole/core/shared";
import {
  applyTimeZone,
  parsePageSize,
  parseSwitch,
  parseTimeZone,
  timeZoneOption,
  timeZoneStore,
} from "../../src/shared/settings.ts";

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

describe("timeZoneOption", () => {
  it('shows the name with spaces, so typing "new york" finds it', () => {
    const { value, label } = timeZoneOption("America/New_York");
    expect(value).toBe("America/New_York");
    expect(label).toMatch(/^America\/New York \(GMT-[45]\)$/);
  });
});

describe("parseTimeZone", () => {
  it("keeps a zone the browser knows and falls back to local time", () => {
    for (const zone of ["UTC", "Asia/Tokyo"]) expect(parseTimeZone(zone)).toBe(zone);
    for (const raw of [null, "", "junk", "Mars/Base"]) expect(parseTimeZone(raw)).toBe("");
  });
});

describe("applyTimeZone", () => {
  afterEach(() => {
    timeZoneStore.set("");
    applyTimeZone();
  });

  it("shows every date in the chosen zone", () => {
    timeZoneStore.set("Asia/Tokyo");
    applyTimeZone();
    expect(formatDate("2026-12-30T23:30:05Z")).toBe("2026-12-31 08:30:05 GMT+9");
  });
});
