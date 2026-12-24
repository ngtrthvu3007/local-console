import { describe, expect, it } from "vitest";
import { textOptions } from "../../src/shared/selectOptions.ts";

describe("textOptions", () => {
  it("textOptions gives each value a label for multiselect tokens", () => {
    expect(textOptions(["s3:ObjectCreated:*"])).toEqual([
      { value: "s3:ObjectCreated:*", label: "s3:ObjectCreated:*" },
    ]);
  });
});
