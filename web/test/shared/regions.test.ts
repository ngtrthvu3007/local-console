import { describe, expect, it } from "vitest";
import {
  findInRegions,
  probeRegions,
  regionChange,
  selectableRegion,
} from "../../src/shared/regions.ts";

describe("selectableRegion", () => {
  it("keeps a region from the list", () => {
    expect(selectableRegion("us-east-1")).toBe("us-east-1");
  });

  it("falls back to the default for a wrong, removed or missing value", () => {
    expect(selectableRegion("mars-north-1")).toBeNull();
    expect(selectableRegion("US-EAST-1")).toBeNull();
    expect(selectableRegion("")).toBeNull();
    expect(selectableRegion(null)).toBeNull();
  });
});

describe("probeRegions", () => {
  it("probes the server region first and skips the current one", () => {
    const regions = probeRegions("us-east-1", "eu-north-1");
    expect(regions[0]).toBe("eu-north-1");
    expect(regions).not.toContain("us-east-1");
    expect(new Set(regions).size).toBe(regions.length);
  });
});

describe("findInRegions", () => {
  it("returns the regions that have resources, skipping regions that fail", async () => {
    const counts: Record<string, number> = { a: 0, b: 2, d: 1 };
    const found = await findInRegions(["a", "b", "c", "d"], async (region) => {
      if (region === "c") throw new Error("boom");
      return counts[region];
    });
    expect(found).toEqual([
      { region: "b", count: 2 },
      { region: "d", count: 1 },
    ]);
  });
});

describe("regionChange", () => {
  const server = "ap-southeast-1";

  it("switches to another listed region and back to the server region", () => {
    expect(regionChange("us-east-1", null, server)).toBe("us-east-1");
    expect(regionChange(server, "us-east-1", server)).toBeNull();
    expect(regionChange(null, "us-east-1", server)).toBeNull();
  });

  it("does nothing for the region already in effect", () => {
    expect(regionChange("us-east-1", "us-east-1", server)).toBeUndefined();
    expect(regionChange(server, null, server)).toBeUndefined();
    expect(regionChange(null, null, server)).toBeUndefined();
    expect(regionChange(null, server, server)).toBeUndefined();
  });

  it("accepts a server region outside the list as a reset", () => {
    expect(regionChange("local-1", "us-east-1", "local-1")).toBeNull();
  });
});

describe("REGIONS", () => {
  it("lists the newer commercial regions", () => {
    for (const region of ["ca-west-1", "mx-central-1", "ap-southeast-5", "ap-southeast-7"]) {
      expect(selectableRegion(region)).toBe(region);
    }
  });
});
