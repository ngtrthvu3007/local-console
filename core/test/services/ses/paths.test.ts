import { describe, expect, it } from "vitest";
import { sesRoutes } from "#services/ses/paths.ts";

describe("sesRoutes", () => {
  it("keeps the template name in the query", () => {
    expect(sesRoutes.template("welcome")).toBe("/ses/templates?template=welcome");
    expect(sesRoutes.editTemplate("welcome")).toBe("/ses/templates/edit?template=welcome");
    expect(sesRoutes.testTemplate("welcome")).toBe("/ses/templates/test?template=welcome");
    expect(sesRoutes.testTemplate("chào & hỏi")).toBe(
      "/ses/templates/test?template=ch%C3%A0o+%26+h%E1%BB%8Fi",
    );
  });
});
