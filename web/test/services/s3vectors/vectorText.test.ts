import { describe, expect, it } from "vitest";
import { NOT_AVAILABLE } from "@localconsole/core/shared";
import { distanceText, metadataSummary } from "../../../src/services/s3vectors/vectorText.ts";

describe("metadataSummary", () => {
  it("puts metadata on one line, quoting and cutting long text", () => {
    expect(metadataSummary({ category: "shoes", page: 2 })).toBe("category: shoes, page: 2");
    expect(metadataSummary({ text: "Running shoes, light" })).toBe('text: "Running shoes, light"');
    expect(metadataSummary({ text: "a ".repeat(100) })).toMatch(/^text: "(a ){30}…"$/);
    expect(metadataSummary({ tags: ["a", "b"] })).toBe('tags: ["a","b"]');
    expect(metadataSummary(undefined)).toBe(NOT_AVAILABLE);
    expect(metadataSummary({})).toBe(NOT_AVAILABLE);
  });
});

describe("distanceText", () => {
  it("shows 4 decimals, never -0, and nothing when there is no distance", () => {
    expect(distanceText(0.29289321881345254)).toBe("0.2929");
    expect(distanceText(-1e-9)).toBe("0.0000");
    expect(distanceText(undefined)).toBe(NOT_AVAILABLE);
  });
});
