import { describe, expect, it } from "vitest";
import { selectedTrigger } from "../../../src/services/lambda/triggerSelection.ts";

describe("selectedTrigger", () => {
  const fresh = {
    id: "apigateway:k9:GET:/x",
    source: "apigateway" as const,
    resource: "orders-http",
    details: "GET /x",
  };
  const clicked = { ...fresh, statementIds: ["s1"] };

  it("reads the latest copy of the selected row", () => {
    expect(selectedTrigger([clicked], fresh)).toBe(clicked);
  });

  it("drops a row that became view-only", () => {
    expect(selectedTrigger([fresh], clicked)).toBeUndefined();
  });
});
