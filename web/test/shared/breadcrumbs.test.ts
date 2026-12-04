import { describe, expect, it } from "vitest";
import { pageTitle } from "../../src/shared/hooks/useBreadcrumbs.ts";

describe("pageTitle", () => {
  it("lists the breadcrumbs from the deepest, then the app name", () => {
    expect(pageTitle([{ text: "Lambda" }, { text: "Functions" }, { text: "todo-api" }])).toBe(
      "todo-api · Functions · Lambda · Local Console",
    );
  });

  it("is the app name alone on Home", () => {
    expect(pageTitle([])).toBe("Local Console");
  });
});
