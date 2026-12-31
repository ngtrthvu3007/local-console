import { test as base, expect, type Locator, type Page } from "@playwright/test";

export { expect };

// Every resource e2e creates has this prefix (clean up with: node it/leftovers.mjs)
export const uniqueName = (kind: string) =>
  `lc-e2e-${kind}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export const LAMBDA_ROLE = "lc-e2e-lambda";

// S3 returns 404 for a bucket without lifecycle / tags; the console treats it as empty, but
// the browser still logs it
const NOT_CONFIGURED_S3_QUERY = /\/aws\/[^/?]+\/\?(lifecycle|tagging)=?$/;
// A function without a resource policy makes Lambda return 404 for GetPolicy; the Triggers tab treats it as no rows
const NOT_CONFIGURED_LAMBDA_POLICY = /\/aws\/2015-03-31\/functions\/[^/]+\/policy$/;
const isExpectedNotFound = (text: string, url: string) =>
  text.includes("404") &&
  (NOT_CONFIGURED_S3_QUERY.test(url) || NOT_CONFIGURED_LAMBDA_POLICY.test(url));

const isAwsRequest = (url: string) => new URL(url).pathname.startsWith("/aws/");

// For tests that leave a dangling reference on purpose: the console's Link probes the deleted
// resource, so the browser logs a 400 / 404. Enable only with test.use({ danglingProbes: true })
const isDanglingProbe = (text: string, url: string) =>
  /status of (400|404)/.test(text) && isAwsRequest(url);
const isFlociOutage = (text: string, url: string) =>
  /status of 504/.test(text) && isAwsRequest(url);

// The API Gateway Test tab deliberately calls methods that return 4xx (missing token, deleted Lambda): the browser still
// logs console.error. Enable only with test.use({ userRequestErrors: true })
const USER_REQUEST_PATH = /^\/aws\/restapis\/[^/]+\/[^/]+\/_user_request_\//;
const isUserRequestError = (text: string, url: string) =>
  /status of 4\d\d/.test(text) && USER_REQUEST_PATH.test(new URL(url).pathname);

// JS errors or console.error on the page fail the test, except network errors the test causes on purpose
export const test = base.extend<{
  pageErrors: string[];
  danglingProbes: boolean;
  userRequestErrors: boolean;
  flociOutage: boolean;
}>({
  danglingProbes: [false, { option: true }],
  userRequestErrors: [false, { option: true }],
  flociOutage: [false, { option: true }],
  pageErrors: [
    async ({ page, danglingProbes, userRequestErrors, flociOutage }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
      page.on("console", (message) => {
        if (message.type() !== "error") return;
        if (isExpectedNotFound(message.text(), message.location().url)) return;
        if (danglingProbes && isDanglingProbe(message.text(), message.location().url)) return;
        if (userRequestErrors && isUserRequestError(message.text(), message.location().url)) return;
        if (flociOutage && isFlociOutage(message.text(), message.location().url)) return;
        errors.push(`console.error: ${message.text()} @ ${message.location().url}`);
      });
      await use(errors);
      expect(errors, "no JavaScript errors on the page").toEqual([]);
    },
    { auto: true },
  ],
});

export const flash = (page: Page) => page.locator('[class*="awsui_flashbar"]');

// `.last()` because the most recently chosen field comes last when both the label and the button match
export async function choose(
  page: Page,
  dialog: Locator,
  field: RegExp,
  option: { name: string | RegExp; exact?: boolean },
) {
  await dialog.getByRole("button", { name: field }).last().click();
  await page.getByRole("option", option).click();
}

export async function runAction(page: Page, action: string) {
  await page.getByRole("button", { name: "Actions" }).click();
  await page.getByRole("menuitem", { name: action, exact: true }).click();
}

// An open panel narrows the page, and then the actions fold into a menu
export const closePanel = (page: Page) => page.getByRole("button", { name: "Close panel" }).click();

// The delete modal requires typing the confirmation text shown in the placeholder
export async function confirmDelete(dialog: Locator) {
  const confirm = dialog.getByRole("textbox");
  if (await confirm.count())
    await confirm.fill((await confirm.getAttribute("placeholder")) ?? "confirm");
  await dialog.getByRole("button", { name: /Delete/ }).click();
}

// The editor is Ace: typing key by key gets brackets auto-closed, so set the value through its instance
export async function setEditor(page: Page, text: string, index = 0) {
  await page
    .locator(".ace_editor")
    .nth(index)
    .evaluate((element, value) => {
      (
        element as unknown as { env: { editor: { setValue(text: string): void } } }
      ).env.editor.setValue(value);
    }, text);
}
