import { expect, type Page } from "@playwright/test";

// On wide screens <main> scrolls, not the page, so measure both
export const horizontalOverflow = (page: Page) =>
  page.evaluate(() =>
    Math.max(
      ...[...document.querySelectorAll("html, main")].map(
        (element) => element.scrollWidth - element.clientWidth,
      ),
    ),
  );

export const expectNoHorizontalOverflow = (page: Page) =>
  expect.poll(() => horizontalOverflow(page)).toBeLessThanOrEqual(1);

export const FULL_PAGE = {
  fullPage: true,
  style: "main { block-size: auto !important; overflow: visible !important }",
};
