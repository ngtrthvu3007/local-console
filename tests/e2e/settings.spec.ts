import { DeleteQueueCommand, SQSClient } from "@aws-sdk/client-sqs";
import type { Page } from "@playwright/test";
import { consoleConfig, createTestQueue, viaConsole } from "../it/helpers.ts";
import { expect, test, uniqueName } from "./fixtures.ts";

const EDITOR_KEY = "localconsole:settings:editor";
const TIME_ZONE_KEY = "localconsole:settings:time-zone";
const THEMES = { lightTheme: "xcode", darkTheme: "dracula" };
// The browser only lists Asia/Saigon, not this name
const ALIAS_TIME_ZONE = "Asia/Ho_Chi_Minh";

const queue = uniqueName("queue");
let sqs: SQSClient;
let queueUrl: string;

test.beforeAll(async () => {
  sqs = new SQSClient(viaConsole((await consoleConfig()).region));
  queueUrl = (await createTestQueue(sqs, queue)).url;
});

test.afterAll(async () => {
  await sqs.send(new DeleteQueueCommand({ QueueUrl: queueUrl }));
});

const save = (page: Page, key: string, value: string) =>
  page.addInitScript(([name, saved]) => localStorage.setItem(name!, saved!), [key, value]);

interface AceElement extends Element {
  env: {
    editor: {
      getTheme(): string;
      session: { getTabSize(): number; getUseWrapMode(): boolean };
    };
  };
}

const editorLook = (page: Page) =>
  page.locator(".ace_editor").evaluate((element) => {
    const { editor } = (element as AceElement).env;
    return {
      theme: editor.getTheme().replace("ace/theme/", ""),
      tabSize: editor.session.getTabSize(),
      fontSize: getComputedStyle(element).fontSize,
      wrap: editor.session.getUseWrapMode(),
    };
  });

const expectTheme = (page: Page, theme: string) =>
  expect.poll(async () => (await editorLook(page)).theme).toBe(theme);

async function openSendMessage(page: Page) {
  await page.goto(`/sqs/queues/${queue}`);
  await page.getByRole("button", { name: "Send message" }).first().click();
  await expect(page.locator(".ace_editor")).toBeVisible();
}

async function pick(page: Page, setting: string, option: string) {
  await page.getByRole("button", { name: new RegExp(`^${setting}`) }).click();
  await page.getByRole("option", { name: option }).click();
}

test("an editor looks as before until something is chosen", async ({ page }) => {
  await openSendMessage(page);
  await expect
    .poll(() => editorLook(page))
    .toEqual({ theme: "dawn", tabSize: 4, fontSize: "14px", wrap: true });
});

test("the preview and other editors follow what is chosen in Settings", async ({ page }) => {
  await page.goto("/settings");
  await pick(page, "Light theme", "Xcode");
  await pick(page, "Tab size", "2 spaces");
  await pick(page, "Font size", "16 px");
  await page.getByRole("checkbox", { name: "Wrap long lines" }).uncheck();

  const chosen = { theme: "xcode", tabSize: 2, fontSize: "16px", wrap: false };
  await expect.poll(() => editorLook(page)).toEqual(chosen);
  await openSendMessage(page);
  await expect.poll(() => editorLook(page)).toEqual(chosen);
});

test("an open editor and its copy button change theme with the appearance", async ({ page }) => {
  await save(page, EDITOR_KEY, JSON.stringify(THEMES));
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/settings");
  await expectTheme(page, THEMES.lightTheme);
  await expect(page.locator(".console-editor__copy")).toHaveClass(/ace-xcode/);

  await page.emulateMedia({ colorScheme: "dark" });
  await expectTheme(page, THEMES.darkTheme);
  await expect(page.locator(".console-editor__copy")).toHaveClass(/ace-dracula/);

  await page.getByRole("button", { name: /^Appearance/ }).click();
  await page.getByRole("menuitem", { name: "Light" }).click();
  await expectTheme(page, THEMES.lightTheme);
});

test("the gear in an editor changes wrapping there only, and leaves the theme to Settings", async ({
  page,
}) => {
  await save(page, EDITOR_KEY, JSON.stringify(THEMES));
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/settings");
  await page
    .locator(".console-editor")
    .getByRole("button", { name: /preferences/i })
    .click();
  const preferences = page.getByRole("dialog");
  await preferences.getByRole("button", { name: /Theme/ }).click();
  await expect(page.getByRole("option")).toHaveText(["Xcode"]);
  await page.keyboard.press("Escape");
  await preferences.getByRole("checkbox").uncheck();
  await preferences.getByRole("button", { name: "Confirm" }).click();
  await expect.poll(async () => (await editorLook(page)).wrap).toBe(false);

  await page.emulateMedia({ colorScheme: "dark" });
  await expectTheme(page, THEMES.darkTheme);
  await expect(page.getByRole("checkbox", { name: "Wrap long lines" })).toBeChecked();
  await openSendMessage(page);
  await expect.poll(async () => (await editorLook(page)).wrap).toBe(true);
});

test("Settings shows a saved time zone the browser list doesn't have", async ({ page }) => {
  await save(page, TIME_ZONE_KEY, ALIAS_TIME_ZONE);
  await page.goto("/settings");
  await expect(page.getByRole("button", { name: /^Time zone/ })).toContainText(ALIAS_TIME_ZONE);
});
