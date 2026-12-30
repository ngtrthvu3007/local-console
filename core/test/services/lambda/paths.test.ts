import { describe, expect, it } from "vitest";
import { lambdaRoutes } from "#services/lambda/paths.ts";

describe("lambdaRoutes", () => {
  it("links to the trigger forms of a function", () => {
    expect(lambdaRoutes.createTrigger("orders")).toBe("/lambda/functions/orders/triggers/create");
    expect(lambdaRoutes.editTrigger("orders", "u-1")).toBe(
      "/lambda/functions/orders/triggers/u-1/edit",
    );
  });
});
