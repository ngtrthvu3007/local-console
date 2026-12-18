import { describe, expect, it } from "vitest";
import { z } from "zod";
import { DEFAULT_GROUPS, FLOCI_SERVICE_OF_GROUP } from "../../src/mcp/constants.ts";
import {
  McpQueryError,
  mcpInstructions,
  selectTools,
  TOOL_GROUP_IDS,
  unavailableToolMessage,
} from "../../src/mcp/registry.ts";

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

/** JSON schema paths of the objects that would drop an unknown field without an error. */
function looseObjects(node: unknown, path = ""): string[] {
  if (typeof node !== "object" || node === null) return [];
  const isLoose = "properties" in node && "type" in node && !("additionalProperties" in node);

  return [
    ...(isLoose ? [path || "/"] : []),
    ...Object.entries(node).flatMap(([key, value]) => looseObjects(value, `${path}/${key}`)),
  ];
}

describe("descriptions", () => {
  it.each(selectTools({ services: ["all", "reset"], readOnly: false }))(
    "$name doesn't point at something only the UI shows",
    ({ description, inputSchema }) => {
      const schema = z.toJSONSchema(inputSchema, { io: "input", unrepresentable: "any" });
      expect(`${description} ${JSON.stringify(schema)}`).not.toMatch(
        /\b(tabs?|buttons?|below|unticked|task page|once this is on)\b/i,
      );
    },
  );
});

describe("input schemas", () => {
  it.each(selectTools({ services: ["all", "reset"], readOnly: false }))(
    "$name refuses unknown fields at every level",
    ({ inputSchema }) => {
      const schema = z.toJSONSchema(inputSchema, { io: "input", unrepresentable: "any" });
      expect(looseObjects(schema)).toEqual([]);
    },
  );
});

describe("unavailableToolMessage", () => {
  it("names the group to add when the URL leaves it out", () => {
    expect(unavailableToolMessage("ssm_read_parameter", { readOnly: false })).toBe(
      "Tool ssm_read_parameter is in the ssm group, which this MCP URL doesn't turn on. Add ssm to ?services= in the MCP URL, or use ?services=all.",
    );
  });

  it("doesn't suggest all for the reset group", () => {
    expect(unavailableToolMessage("floci_reset_data", { readOnly: false })).toBe(
      "Tool floci_reset_data is in the reset group, which this MCP URL doesn't turn on. Add reset to ?services= in the MCP URL.",
    );
  });

  it("says read_only hides a write tool", () => {
    expect(unavailableToolMessage("sqs_delete_queue", { services: ["sqs"], readOnly: true })).toBe(
      "Tool sqs_delete_queue changes data, and this MCP URL has read_only=true. Remove read_only=true from the MCP URL to use it.",
    );
  });

  it("leaves available and unknown tools to the MCP server", () => {
    expect(unavailableToolMessage("sqs_read_queue", { services: ["sqs"], readOnly: true })).toBe(
      undefined,
    );
    expect(unavailableToolMessage("nope_tool", { readOnly: false })).toBe(undefined);
  });
});

describe("FLOCI_SERVICE_OF_GROUP", () => {
  it("maps every tool group except floci and reset to a Floci service", () => {
    const groups = new Set(
      selectTools({ services: ["all"], readOnly: false }).map((tool) => tool.name.split("_")[0]),
    );
    groups.delete("floci");
    expect(Object.keys(FLOCI_SERVICE_OF_GROUP).toSorted()).toEqual([...groups].toSorted());
  });
});

describe("terraform group", () => {
  it("is on by default, and force unlock needs read_only off", () => {
    expect(namesOf({ readOnly: false })).toContain("terraform_read_state");
    expect(namesOf({ readOnly: false })).toContain("terraform_force_unlock");
    expect(namesOf({ readOnly: true })).not.toContain("terraform_force_unlock");
    expect(FLOCI_SERVICE_OF_GROUP.terraform).toBe("s3");
  });
});

describe("mcpInstructions", () => {
  it("names the groups on, the groups off and how to turn them on", () => {
    const text = mcpInstructions({ services: ["sqs"], readOnly: false });
    expect(text).toContain("sqs");
    expect(text).toContain("?services=");
    expect(text).toContain("turn the floci group on and call floci_read_status");
    expect(text).not.toContain("Call floci_read_status first");
    expect(text).not.toContain("Read-only");
  });

  it("tells the agent to call floci_read_status first when floci is on", () => {
    expect(mcpInstructions({ readOnly: false })).toContain(
      "Call floci_read_status first when something doesn't work.",
    );
  });

  it("stays under 600 characters with every group off but floci, and read-only", () => {
    const text = mcpInstructions({ services: ["sqs"], readOnly: true });
    expect(text.length).toBeLessThan(600);
  });

  it("says writes are off with readOnly", () => {
    expect(mcpInstructions({ services: ["sqs"], readOnly: true })).toContain(
      "Read-only: writes are off, reads of secret values are not.",
    );
  });

  it("only mentions reset as off when every other group is on", () => {
    const text = mcpInstructions({
      services: TOOL_GROUP_IDS.filter((id) => id !== "reset"),
      readOnly: false,
    });
    expect(text).toContain("reset");
    expect(text).toContain("every group except reset");
  });
});
