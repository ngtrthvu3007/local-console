import { describe, expect, it } from "vitest";
import { services } from "../../src/registry.ts";
import type { ServiceGroup } from "../../src/shared/constants.ts";
import { navGroups, parseOpenGroups, toggleOpenGroup } from "../../src/shared/navGroups.ts";

const memberIds = (groups: ReturnType<typeof navGroups>, group: string) =>
  groups.find((entry) => entry.group === group)?.members.map((service) => service.id);

const expandedGroups = (groups: ReturnType<typeof navGroups>) =>
  groups.filter((entry) => entry.expanded).map((entry) => entry.group);

describe("navGroups", () => {
  it("leaves a pinned service out of its group", () => {
    const groups = navGroups(services, ["sqs"], []);

    expect(memberIds(groups, "messaging")).not.toContain("sqs");
    expect(memberIds(groups, "messaging")).toContain("sns");
  });

  it("drops a group whose services are all pinned", () => {
    const groups = navGroups(services, ["cloudfront", "apigateway"], []);

    expect(groups.map((entry) => entry.group)).not.toContain("networking");
  });

  it("opens the group of the current service only", () => {
    expect(expandedGroups(navGroups(services, [], [], "kms"))).toEqual(["security"]);
  });

  it("opens the groups the user opened", () => {
    expect(expandedGroups(navGroups(services, [], ["compute"]))).toEqual(["compute"]);
  });

  it("forces no group open when the current service is pinned", () => {
    expect(expandedGroups(navGroups(services, ["kms"], [], "kms"))).toEqual([]);
  });

  it("keeps the sidebar order of SERVICE_GROUPS", () => {
    expect(navGroups(services, [], []).map((entry) => entry.group)).toEqual([
      "compute",
      "storage",
      "networking",
      "messaging",
      "security",
      "management",
      "ai",
    ]);
  });
});

describe("parseOpenGroups", () => {
  it("falls back to none when never saved or broken", () => {
    expect(parseOpenGroups(null)).toEqual([]);
    expect(parseOpenGroups("{bad")).toEqual([]);
    expect(parseOpenGroups('{"a":1}')).toEqual([]);
  });

  it("keeps known groups only", () => {
    expect(parseOpenGroups('["compute","gone",1]')).toEqual(["compute"]);
  });
});

describe("toggleOpenGroup", () => {
  it("adds or removes the group", () => {
    expect(toggleOpenGroup(["compute"], "security", true)).toEqual(["compute", "security"]);
    expect(toggleOpenGroup(["compute", "security"], "compute", false)).toEqual(["security"]);
  });

  it("returns the same array when nothing changes", () => {
    const open: ServiceGroup[] = ["compute"];

    expect(toggleOpenGroup(open, "compute", true)).toBe(open);
    expect(toggleOpenGroup(open, "security", false)).toBe(open);
  });
});
