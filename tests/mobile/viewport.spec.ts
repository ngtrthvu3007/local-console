import { test, expect, resourceName } from "./fixtures.ts";

test.describe("touch viewport edges", () => {
  test.use({ isMobile: true, hasTouch: true });

  for (const width of [390, 430]) {
    test(`Home fills the ${width}px touch viewport without a reserved gutter`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/");
      await expect(page.getByRole("heading", { level: 1, name: "Console Home" })).toBeVisible();
      await expect(page.locator("html")).toHaveCSS("scrollbar-gutter", "auto");
      const edges = await page.locator("#top-nav").evaluate((element) => {
        const bounds = element.getBoundingClientRect();
        return { left: bounds.left, right: bounds.right, viewport: window.innerWidth };
      });
      expect(edges.left).toBe(0);
      expect(edges.right).toBeCloseTo(edges.viewport, 0);
      await page.screenshot({
        path: testInfo.outputPath("home-touch.png"),
        animations: "disabled",
      });
    });
  }

  test("tapping the code editor doesn't open Ace's own menu over the code", async ({ page }) => {
    await page.goto(`/lambda/functions/${resourceName}?tab=test`);
    const editor = page.locator(".ace_editor").first();
    await editor.locator(".ace_content").tap();
    await expect(editor.locator(".ace_text-input")).toBeFocused();
    await expect(editor.locator(".ace_mobile-menu")).toHaveCount(0);
  });
});

test("the find shortcut opens the search box in the code editor", async ({ page }) => {
  await page.goto(`/lambda/functions/${resourceName}?tab=test`);
  const editor = page.locator(".ace_editor").first();
  await editor.locator(".ace_content").click();
  await expect(editor.locator(".ace_text-input")).toBeFocused();
  await page.keyboard.press("ControlOrMeta+f");
  await expect(editor.locator(".ace_search_field").first()).toBeFocused();
});

test("on desktop the scrollbar starts under the top bar, and the sidebar stays in place", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 500 });
  await page.goto("/settings");
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  await expect(page.locator("html")).toHaveCSS("scrollbar-gutter", "auto");
  const content = page.getByRole("main");
  await expect(content).toHaveCSS("overflow-y", "scroll");

  const sidebar = page.getByRole("navigation", { name: "Side navigation" });
  const before = await sidebar.boundingBox();
  await page.mouse.move(900, 300);
  await page.mouse.wheel(0, 300);
  await expect.poll(() => content.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  expect(await sidebar.boundingBox()).toEqual(before);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test("scrolling keys work right after a page opens, and Tab still starts at the top", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 500 });
  for (const key of ["PageDown", "Space", "End", "ArrowDown"]) {
    await page.goto("/settings");
    await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
    await page.keyboard.press(key);
    await expect
      .poll(() => page.getByRole("main").evaluate((element) => element.scrollTop), key)
      .toBeGreaterThan(0);
  }

  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.locator(".console-skip-link a")).toBeFocused();
});

test("printing includes what is below the fold", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 500 });
  await page.goto("/settings");
  await expect(page.locator(".ace_editor")).toBeVisible();
  await page.emulateMedia({ media: "print" });
  const hidden = await page
    .getByRole("main")
    .evaluate((element) => element.scrollHeight - element.clientHeight);
  expect(hidden).toBeLessThanOrEqual(1);
});
