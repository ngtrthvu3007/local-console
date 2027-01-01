import type { Locator } from "@playwright/test";
import { test, expect } from "./fixtures.ts";

const SECTION_TITLE = "How apps and Lambda reach the AI service";
const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 600, height: 800 },
  // Short, so the section starts below the fold
  { width: 1440, height: 500 },
];

// Hit-tests the top edge, where a sticky bar covers first: toBeInViewport passes under a bar too
const isUncovered = (locator: Locator) =>
  locator.evaluate((element) => {
    const box = element.getBoundingClientRect();
    return element.contains(document.elementFromPoint(box.left + box.width / 2, box.top + 1));
  });

for (const viewport of VIEWPORTS) {
  test(`a link to an AI Overview section opens it in view at ${viewport.width}px`, async ({
    page,
  }) => {
    // AI off
    await page.route(
      (url) => url.pathname.startsWith("/api/ai/"),
      (route) => route.fulfill({ status: 502 }),
    );
    await page.setViewportSize(viewport);
    await page.goto("/ai#connect");

    const heading = page.getByRole("heading", { level: 3, name: SECTION_TITLE });
    const toggle = page.getByRole("button", { name: SECTION_TITLE });
    // The Get started box grows when the status check answers, which moves the section
    await expect(page.getByRole("main").getByText("AI service isn't running")).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect.poll(() => isUncovered(heading)).toBe(true);

    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await page.getByRole("link", { name: "How apps and Lambda reach it" }).click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect.poll(() => isUncovered(heading)).toBe(true);
  });
}
