import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { TABLE_PAGE_SIZE } from "../../src/shared/constants.ts";
import {
  parseCollectionParams,
  useCollectionParams,
} from "../../src/shared/hooks/useCollectionParams.ts";
import { pageSizeStore } from "../../src/shared/settings.ts";

const parse = (query: string, filterParam?: string) =>
  parseCollectionParams(new URLSearchParams(query), filterParam);

describe("parseCollectionParams", () => {
  it("reads filter, sort, direction and page", () => {
    expect(parse("q=orders&sort=Runtime&desc=1&page=3")).toEqual({
      filteringText: "orders",
      sortingField: "Runtime",
      sortingDescending: true,
      currentPageIndex: 3,
    });
  });

  it("falls back to the defaults when the URL has nothing", () => {
    expect(parse("")).toEqual({
      filteringText: "",
      sortingField: undefined,
      sortingDescending: false,
      currentPageIndex: 1,
    });
  });

  it("ignores a page that is not a positive whole number", () => {
    for (const page of ["0", "-2", "1.5", "abc", ""]) {
      expect(parse(`page=${page}`).currentPageIndex).toBe(1);
    }
  });

  it("sorts ascending unless desc is 1, and ignores an empty sort", () => {
    expect(parse("sort=Runtime&desc=true").sortingDescending).toBe(false);
    expect(parse("sort=").sortingField).toBeUndefined();
  });

  it("reads the filter from a page's own parameter", () => {
    expect(parse("search=a%40b.c&q=other", "search").filteringText).toBe("a@b.c");
  });
});

describe("useCollectionParams", () => {
  const rows = Array.from({ length: TABLE_PAGE_SIZE + 1 }, (_, index) => ({
    name: `row-${index}`,
  }));
  const Rows = () => {
    const { items, collectionProps } = useCollectionParams(rows, { filtering: { empty: "None" } });
    return createElement("p", null, items.length, collectionProps.empty);
  };
  const render = (url: string) =>
    renderToStaticMarkup(
      createElement(MemoryRouter, { initialEntries: [url] }, createElement(Rows)),
    );

  afterEach(() => pageSizeStore.set(TABLE_PAGE_SIZE));

  it("uses the page size from Settings", () => {
    pageSizeStore.set(50);
    expect(render("/")).toContain(`<p>${rows.length}`);
  });

  it("pages the list and offers to clear a filter nothing matches, without options", () => {
    expect(render("/")).toContain(`<p>${TABLE_PAGE_SIZE}`);
    expect(render("/?page=2")).toContain("<p>1");
    expect(render("/?q=nothing")).toMatch(/<p>0.*No matches.*Clear filter/s);
  });
});
