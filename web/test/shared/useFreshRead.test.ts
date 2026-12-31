import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { useFreshRead } from "../../src/shared/hooks/useFreshRead.ts";

const READ_BEFORE = 0;
const READ_AFTER = Infinity;

function read(query: { dataUpdatedAt: number; isFetching: boolean }) {
  let result: { data?: string; isLoading: boolean } | undefined;
  const Probe = () => {
    result = useFreshRead({ data: "definition", ...query });
    return null;
  };
  renderToStaticMarkup(createElement(Probe));
  return result;
}

describe("useFreshRead", () => {
  it("waits while a copy from before the page opened is read again", () => {
    expect(read({ dataUpdatedAt: READ_BEFORE, isFetching: true })).toMatchObject({
      data: undefined,
      isLoading: true,
    });
  });

  it("never gives the old copy, even when reading again failed", () => {
    expect(read({ dataUpdatedAt: READ_BEFORE, isFetching: false })).toMatchObject({
      data: undefined,
      isLoading: false,
    });
  });

  it("keeps the fresh copy during later reads, so the form stays open", () => {
    expect(read({ dataUpdatedAt: READ_AFTER, isFetching: true })).toMatchObject({
      data: "definition",
      isLoading: false,
    });
  });
});
