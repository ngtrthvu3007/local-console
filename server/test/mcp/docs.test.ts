import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { ALL_GROUPS, RESET_GROUP } from "../../src/mcp/constants.ts";
import { selectTools } from "../../src/mcp/registry.ts";

const guide = readFileSync(new URL("../../../docs/guide/mcp.md", import.meta.url), "utf8");
const TOOL_ROW = /^\| `([a-z0-9]+_\w+)`/gm;

it("docs/guide/mcp.md lists every MCP tool once, and no others", () => {
  const documented = [...guide.matchAll(TOOL_ROW)].map(([, name]) => name);
  const tools = selectTools({ services: [ALL_GROUPS, RESET_GROUP], readOnly: false });
  expect(documented.toSorted()).toEqual(tools.map((tool) => tool.name).toSorted());
});
