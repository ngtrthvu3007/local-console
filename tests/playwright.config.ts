import { defineConfig, devices } from "@playwright/test";

// E2E + UI/responsive run against the running console (docker-compose.yml next to this file)
const baseURL = process.env.LOCAL_CONSOLE_URL ?? "http://localhost:3701";
// Mobile runs against the dev frontend (npm run dev:web) with in-browser API fixtures, no Floci needed
const MOBILE_BASE_URL = process.env.LOCAL_CONSOLE_URL ?? "http://127.0.0.1:5173";

// Breakpoints from the console code: 900px folds buttons into a dropdown, 688px is Cloudscape's phone width
const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  laptop: { width: 1024, height: 768 },
  tablet: { width: 768, height: 1024 },
  phone: { width: 390, height: 844 },
};

export default defineConfig({
  outputDir: "results/playwright",
  reporter: [["list"], ["html", { outputFolder: "results/report", open: "never" }]],
  // One shared Floci: run serially so tests don't trample each other's data
  workers: 1,
  fullyParallel: false,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL,
    launchOptions: { executablePath: process.env.CHROME_PATH },
    // Disable the console's motion (fade, slide, smooth scroll) for stable positions and screenshots
    contextOptions: { reducedMotion: "reduce" },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "e2e",
      testDir: "e2e",
      use: { ...devices["Desktop Chrome"], viewport: VIEWPORTS.desktop },
    },
    // Captures components in interactive states for UX review (desktop + phone in the same spec)
    {
      name: "ux",
      testDir: "ux",
      use: { ...devices["Desktop Chrome"], viewport: VIEWPORTS.desktop },
    },
    ...Object.entries(VIEWPORTS).map(([name, viewport]) => ({
      name: `ui-${name}`,
      testDir: "ui",
      use: { ...devices["Desktop Chrome"], viewport, isMobile: false },
    })),
    {
      name: "mobile",
      testDir: "mobile",
      timeout: 60_000,
      expect: { timeout: 8_000 },
      outputDir: "results/playwright/mobile",
      use: { baseURL: MOBILE_BASE_URL },
    },
  ],
});
