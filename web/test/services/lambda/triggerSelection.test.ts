import { describe, expect, it } from "vitest";
import {
  editableMappingId,
  selectedTrigger,
} from "../../../src/services/lambda/triggerSelection.ts";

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

describe("editableMappingId", () => {
  const row = { id: "mapping:u-1", resource: "orders", details: "", mapping: { UUID: "u-1" } };

  it("gives the UUID of a queue, table or stream trigger", () => {
    for (const source of ["sqs", "dynamodb", "kinesis"] as const) {
      expect(editableMappingId({ ...row, source })).toBe("u-1");
    }
  });

  it("gives nothing for triggers without an editable mapping", () => {
    expect(editableMappingId(undefined)).toBeUndefined();
    expect(editableMappingId({ ...row, source: "s3", mapping: undefined })).toBeUndefined();
  });
});
