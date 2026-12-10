import { describe, expect, it } from "vitest";
import { DEFAULT_GROUPS } from "../../src/mcp/constants.ts";
import { McpQueryError, selectTools } from "../../src/mcp/registry.ts";

const namesOf = (options: Parameters<typeof selectTools>[0]) =>
  selectTools(options).map((tool) => tool.name);

const groupOf = (name: string) => name.split("_")[0];

describe("selectTools", () => {
  it("has only the default groups when services is left out", () => {
    const names = namesOf({ readOnly: false });
    expect(names).toContain("floci_read_status");
    expect(names).toContain("sqs_delete_queue");
    expect(names).toContain("ses_read_email");
    expect(names).toContain("s3_read_bucket");
    expect(names).not.toContain("floci_reset_data");
    expect(names.every((name) => DEFAULT_GROUPS.includes(groupOf(name)))).toBe(true);
  });

  it("has every group except reset with all, and adds reset when named", () => {
    const all = namesOf({ services: ["all"], readOnly: false });
    expect(all).not.toContain("floci_reset_data");
    expect(namesOf({ services: ["all", "reset"], readOnly: false }).toSorted()).toEqual(
      [...all, "floci_reset_data"].toSorted(),
    );
    expect(namesOf({ services: ["all", "sqs"], readOnly: false })).toEqual(all);
  });

  it("keeps only the read tools of the chosen groups with readOnly", () => {
    expect(namesOf({ services: ["sqs"], readOnly: true })).toEqual([
      "sqs_read_queue",
      "sqs_peek_message",
    ]);
  });

  it("has the reset tool only when reset is named, and never with readOnly", () => {
    expect(namesOf({ services: ["reset"], readOnly: false })).toEqual(["floci_reset_data"]);
    expect(namesOf({ services: ["reset"], readOnly: true })).toEqual([]);
  });

  it("rejects an unknown group and lists the valid ones and all", () => {
    expect(() => namesOf({ services: ["sqs", "nope"], readOnly: false })).toThrow(McpQueryError);
    expect(() => namesOf({ services: ["nope"], readOnly: false })).toThrow(/nope.*sqs, ses.*all/);
  });
});
