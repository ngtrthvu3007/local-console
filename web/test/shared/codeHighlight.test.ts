import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import jsonHighlight from "@cloudscape-design/code-view/highlight/json";
import shHighlight from "@cloudscape-design/code-view/highlight/sh";
import {
  hclHighlight,
  jsonHighlightIfValid,
  shHighlightIfScript,
  tomlHighlight,
} from "../../src/shared/codeHighlight.ts";

describe("jsonHighlightIfValid", () => {
  it.each(['{"a":1}', "[1,2]"])("colors valid JSON: %s", (text) => {
    expect(jsonHighlightIfValid(text)).toBe(jsonHighlight);
  });

  it.each(["plain text", '{"a":', "", "   ", undefined])("leaves %j uncolored", (text) => {
    expect(jsonHighlightIfValid(text)).toBeUndefined();
  });
});

describe("shHighlightIfScript", () => {
  it.each(["#!/bin/bash\necho hi", "#!/usr/bin/env sh\n", "#!/bin/zsh"])(
    "colors a shell script: %j",
    (text) => {
      expect(shHighlightIfScript(text)).toBe(shHighlight);
    },
  );

  it.each([
    "#!/usr/bin/env python3\nprint(1)",
    "#cloud-config\npackages: []",
    "echo hi",
    undefined,
  ])("leaves %j uncolored", (text) => {
    expect(shHighlightIfScript(text)).toBeUndefined();
  });
});

describe("hclHighlight", () => {
  it("colors a Terraform block", () => {
    const html = renderToStaticMarkup(hclHighlight?.('terraform {\n  backend "s3" {}\n}'));

    expect(html).toContain("ace_storage");
    expect(html).toContain('<span class="ace_string">s3</span>');
  });
});

describe("tomlHighlight", () => {
  it("colors a table and its values", () => {
    const html = renderToStaticMarkup(tomlHighlight?.('[mcp_servers.local-console]\nurl = "x"'));

    expect(html).toContain("ace_variable");
    expect(html).toContain("ace_string");
  });
});
