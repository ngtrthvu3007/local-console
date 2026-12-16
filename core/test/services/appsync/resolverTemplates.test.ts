import { describe, expect, it } from "vitest";
import {
  DATA_SOURCE_TYPES,
  RESOLVER_KINDS,
  RUNTIMES,
  VTL_VERSION,
} from "#services/appsync/constants.ts";
import {
  PIPELINE_TEMPLATE,
  isUntouched,
  newFunctionForm,
  newResolverForm,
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

describe("newResolverForm / newFunctionForm", () => {
  const dataSources = [
    { name: "todos", type: DATA_SOURCE_TYPES.dynamodb },
    { name: "fn", type: DATA_SOURCE_TYPES.lambda },
  ];

  it("starts a unit JS resolver on the first data source with its template", () => {
    expect(newResolverForm(dataSources)).toEqual({
      kind: RESOLVER_KINDS.unit,
      dataSourceName: "todos",
      functionIds: [""],
      runtime: RUNTIMES.js,
      code: templateFor(DATA_SOURCE_TYPES.dynamodb, RUNTIMES.js).code,
      request: "",
      response: "",
    });
  });

  it("picks the template from what is sent, not from the first data source", () => {
    const invoke = templateFor(DATA_SOURCE_TYPES.lambda, RUNTIMES.js).code;
    expect(newResolverForm(dataSources, { dataSourceName: "fn" }).code).toBe(invoke);
    expect(newFunctionForm(dataSources, { name: "f", dataSourceName: "fn" })).toMatchObject({
      name: "f",
      code: invoke,
    });
    expect(newResolverForm(dataSources, { kind: RESOLVER_KINDS.pipeline }).code).toBe(
      PIPELINE_TEMPLATE.js.code,
    );
  });

  it("keeps the code that is sent and fills the rest from the template", () => {
    const template = templateFor(DATA_SOURCE_TYPES.dynamodb, RUNTIMES.vtl);
    const sent = { runtime: RUNTIMES.vtl, request: "X" };
    const filled = { code: "", request: "X", response: template.response };
    expect(newResolverForm(dataSources, sent)).toMatchObject(filled);
    expect(newFunctionForm(dataSources, sent)).toMatchObject(filled);
  });

  it("uses the None template without data sources", () => {
    const { code } = templateFor(DATA_SOURCE_TYPES.none, RUNTIMES.js);
    expect(newResolverForm([])).toMatchObject({ dataSourceName: "", code });
    expect(newFunctionForm([])).toMatchObject({ name: "", dataSourceName: "", code });
  });
});
