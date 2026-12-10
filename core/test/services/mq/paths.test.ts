import { describe, expect, it } from "vitest";
import { mqRoutes } from "#services/mq/paths.ts";

describe("mqRoutes", () => {
  it("builds the broker path", () => {
    expect(mqRoutes.broker("b-1234")).toBe("/mq/brokers/b-1234");
  });
});
