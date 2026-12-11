import { describe, expect, it } from "vitest";
import { awsPageShape, pageShape, required } from "../../src/mcp/input.ts";

describe("required", () => {
  it("returns a value that is there", () => {
    expect(required("orders", "bucket")).toBe("orders");
  });

  it("asks for a missing value by name", () => {
    expect(() => required(undefined, "bucket")).toThrow("Enter bucket.");
  });
});

describe("awsPageShape", () => {
  it("takes any string as nextToken, where pageShape wants an offset", () => {
    const token = "f/38093839803/s";
    expect(awsPageShape.nextToken.safeParse(token).success).toBe(true);
    expect(pageShape.nextToken.safeParse(token).success).toBe(false);
    expect(awsPageShape.nextToken.safeParse(undefined).success).toBe(true);
  });

  it("limits the page like pageShape", () => {
    expect(awsPageShape.limit).toBe(pageShape.limit);
  });
});
