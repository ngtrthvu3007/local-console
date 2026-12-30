import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { LAMBDA_ROUTE_PATTERNS, LAMBDA_SERVICE_ID, lambdaRoutes } from "@localconsole/core/lambda";
import { TriggerForm } from "../../../../src/services/lambda/pages/TriggerForm.tsx";

const LIST_ERROR = "Cognito is unavailable";
const ADD_FORM = "Add trigger form";
const FIRST_LOAD = { isLoading: true, isFetched: false };
const FAILED = { isError: true, error: new Error(LIST_ERROR), isFetched: true };
const RELOADING_AFTER_FAILURE = { isLoading: true, isFetched: true };

let list: object;

vi.mock("../../../../src/services/lambda/hooks/useFunctions.ts", () => ({
  useFunction: () => ({ data: { Configuration: { FunctionArn: "arn" } } }),
}));
vi.mock("../../../../src/services/lambda/hooks/useTriggers.ts", () => ({
  useTriggers: () => list,
  useAddTrigger: () => ({}),
  useEditTrigger: () => ({}),
}));
vi.mock("../../../../src/services/lambda/components/AddTriggerForm.tsx", () => ({
  AddTriggerForm: () => ADD_FORM,
}));

const render = (path: string, url: string) =>
  renderToStaticMarkup(
    createElement(
      MemoryRouter,
      { basename: `/${LAMBDA_SERVICE_ID}`, initialEntries: [url] },
      createElement(
        Routes,
        null,
        createElement(Route, { path, element: createElement(TriggerForm) }),
      ),
    ),
  );

const renderAdd = () =>
  render(LAMBDA_ROUTE_PATTERNS.createTrigger, lambdaRoutes.createTrigger("orders"));
const renderEdit = () =>
  render(LAMBDA_ROUTE_PATTERNS.editTrigger, lambdaRoutes.editTrigger("orders", "u-1"));

describe("TriggerForm", () => {
  it("waits for the first load of the trigger list before adding", () => {
    list = FIRST_LOAD;
    expect(renderAdd()).not.toContain(ADD_FORM);
  });

  it("still opens the form to add a trigger when the list fails", () => {
    list = FAILED;
    expect(renderAdd()).toBe(ADD_FORM);
  });

  it("keeps the add form while a failed list loads again", () => {
    list = RELOADING_AFTER_FAILURE;
    expect(renderAdd()).toBe(ADD_FORM);
  });

  it("shows the error when editing a trigger and the list fails", () => {
    list = FAILED;
    const page = renderEdit();

    expect(page).toContain(LIST_ERROR);
    expect(page).not.toContain(ADD_FORM);
  });
});
