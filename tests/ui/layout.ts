import { join } from "node:path";
import type { Page, TestInfo } from "@playwright/test";
import { expect } from "../e2e/fixtures.ts";

/** Aria snapshot line for an unnamed interactive element: "- button" or "- button [disabled]". */
const UNNAMED_CONTROL =
  /^\s*- (button|link|checkbox|radio|textbox|combobox|searchbox|switch|tab)( \[[^\]"]*\])*:?$/;

export async function checkHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth,
    viewport: document.documentElement.clientWidth,
  }));
  expect.soft(overflow.page, "no horizontal scroll").toBeLessThanOrEqual(overflow.viewport + 1);
}

/** Screenshots for visual UX review: results/screens/<viewport>/<name>.png */
export const capture = (page: Page, { project }: TestInfo, name: string) =>
  page.screenshot({
    path: join(project.testDir, "..", "results", "screens", project.name, `${name}.png`),
    fullPage: true,
  });

export async function checkLayout(page: Page, testInfo: TestInfo, name: string) {
  await checkHorizontalScroll(page);
  expect.soft(await page.getByRole("heading", { level: 1 }).count(), "exactly one h1").toBe(1);

  const snapshot = await page.locator("body").ariaSnapshot();
  const unnamed = snapshot.split("\n").filter((line) => UNNAMED_CONTROL.test(line));
  expect.soft(unnamed, "every control has an accessible name").toEqual([]);

  await capture(page, testInfo, name);
}
