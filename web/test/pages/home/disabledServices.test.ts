import { describe, expect, it } from "vitest";
import { disabledServices } from "../../../src/pages/home/disabledServices.ts";

const fixture = [
  { id: "apigateway", flociKeys: ["apigateway", "apigatewayv2"] },
  { id: "ses", flociKeys: ["email"] },
];
const ids = (list: { id: string }[]) => list.map((service) => service.id);

describe("disabledServices", () => {
  it("lists a service when any of its keys is not running", () => {
    const flociServices = { apigateway: "running", apigatewayv2: "available", email: "running" };

    expect(ids(disabledServices(fixture, flociServices))).toEqual(["apigateway"]);
  });

  it("lists nothing when every key is running", () => {
    const flociServices = { apigateway: "running", apigatewayv2: "running", email: "running" };

    expect(disabledServices(fixture, flociServices)).toEqual([]);
  });

  it("ignores keys Floci does not report", () => {
    expect(disabledServices(fixture, {})).toEqual([]);
  });
});
