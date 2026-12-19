import { describe, expect, it } from "vitest";
import { parseCollapsedSections } from "../../../src/pages/home/homeSections.ts";

describe("parseCollapsedSections", () => {
  it("keeps every section open when nothing was saved", () => {
    expect(parseCollapsedSections(null)).toEqual([]);
  });

  it("keeps every section open when the saved value is junk", () => {
    expect(parseCollapsedSections("{bad")).toEqual([]);
  });

  it("keeps only known section ids", () => {
    expect(parseCollapsedSections('[1,"connect-agent","gone"]')).toEqual(["connect-agent"]);
  });
});
