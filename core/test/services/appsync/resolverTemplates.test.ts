import { describe, expect, it } from "vitest";
import { DATA_SOURCE_TYPES, RUNTIMES, VTL_VERSION } from "#services/appsync/constants.ts";
import {
  PIPELINE_TEMPLATE,
  isUntouched,
  templateFor,
} from "#services/appsync/resolverTemplates.ts";

describe("templateFor", () => {
  it.each([
    [DATA_SOURCE_TYPES.none, "payload: ctx.args", '"payload": $util.toJson($ctx.args)'],
    [DATA_SOURCE_TYPES.dynamodb, 'operation: "GetItem"', '"operation": "GetItem"'],
    [DATA_SOURCE_TYPES.lambda, 'operation: "Invoke"', '"operation": "Invoke"'],
  ])("starts %s resolvers with the matching request", (type, js, vtl) => {
    expect(templateFor(type, RUNTIMES.js).code).toContain(js);
    expect(templateFor(type, RUNTIMES.vtl).request).toContain(vtl);
    expect(templateFor(type, RUNTIMES.vtl).request).toContain(VTL_VERSION);
    expect(templateFor(type, RUNTIMES.vtl).response).toBeDefined();
  });

  it("uses the None template for data source types without one", () => {
    expect(templateFor("HTTP", RUNTIMES.js)).toBe(templateFor(DATA_SOURCE_TYPES.none, RUNTIMES.js));
    expect(templateFor("HTTP", RUNTIMES.vtl)).toBe(
      templateFor(DATA_SOURCE_TYPES.none, RUNTIMES.vtl),
    );
  });
});

describe("isUntouched", () => {
  const js = templateFor(DATA_SOURCE_TYPES.none, RUNTIMES.js);
  const vtl = templateFor(DATA_SOURCE_TYPES.none, RUNTIMES.vtl);

  it("is true while every field is empty, blank or the template's text", () => {
    expect(isUntouched({}, js)).toBe(true);
    expect(isUntouched({ code: " \n " }, js)).toBe(true);
    expect(isUntouched({ code: js.code, request: "", response: "" }, js)).toBe(true);
    expect(isUntouched(vtl, vtl)).toBe(true);
    expect(isUntouched(PIPELINE_TEMPLATE[RUNTIMES.vtl], PIPELINE_TEMPLATE[RUNTIMES.vtl])).toBe(
      true,
    );
  });

  it("is false once a field differs from the template", () => {
    expect(isUntouched({ code: "my code" }, js)).toBe(false);
    expect(isUntouched({ request: "{}" }, js)).toBe(false);
    expect(isUntouched({ ...vtl, response: "$ctx.result" }, vtl)).toBe(false);
  });
});
