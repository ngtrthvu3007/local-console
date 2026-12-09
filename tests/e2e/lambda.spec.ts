import { confirmDelete, expect, flash, test, uniqueName } from "./fixtures.ts";

const functionName = uniqueName("fn");
const envFunctionName = uniqueName("fn-env");

test.describe.configure({ mode: "serial" });

test("create a function from the Hello world template", async ({ page }) => {
  await page.goto("/lambda/functions/create");
  await page.getByRole("textbox", { name: "Function name" }).fill(functionName);
  await page.getByRole("button", { name: "Create function" }).click();
  await expect(page).toHaveURL(new RegExp(`/lambda/functions/${functionName}`));
  await expect(page.getByRole("heading", { level: 1, name: functionName })).toBeVisible();
});

test("test the function and see the result", async ({ page }) => {
  await page.goto(`/lambda/functions/${functionName}?tab=test`);
  await page.getByRole("button", { name: "Test", exact: true }).click();
  // Lambda runs in a real container: the first start can take a few seconds
  await expect(page.getByText(/succeeded/i)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByLabel("Log output")).toContainText("Received event:");
});

test("explains async retries on the Monitor tab", async ({ page }) => {
  await page.goto(`/lambda/functions/${functionName}?tab=monitor`);
  await expect(
    page.getByText(
      "Failed async invocations (SNS, S3, EventBridge) are retried up to 2 times, about 1 and 2 minutes apart.",
    ),
  ).toBeVisible();

  await page.getByRole("button", { name: "Asynchronous invocation" }).click();
  await expect(page).toHaveURL(/tab=configuration/);
  await expect(page.getByRole("heading", { name: "Asynchronous invocation" })).toBeVisible();
});

test("blocks a duplicate function name instead of creating it", async ({ page }) => {
  await page.goto("/lambda/functions/create");
  await page.getByRole("textbox", { name: "Function name" }).fill(functionName);
  await page.getByRole("button", { name: "Create function" }).click();

  await expect(page.getByText(`A function named ${functionName} already exists.`)).toBeVisible();
  await expect(page).toHaveURL(/\/lambda\/functions\/create$/);
  await expect(flash(page).getByText("Created")).toHaveCount(0);
  await page.getByRole("link", { name: "Open the existing function" }).click();
  await expect(page.getByRole("heading", { level: 1, name: functionName })).toBeVisible();
});

test("create a function with environment variables", async ({ page }) => {
  await page.goto("/lambda/functions/create");
  await page.getByRole("textbox", { name: "Function name" }).fill(envFunctionName);
  await page.getByText("Additional settings").click();
  await page.getByRole("button", { name: "Add environment variable" }).click();
  await page.getByRole("textbox", { name: "Key" }).fill("STAGE");
  await page.getByRole("textbox", { name: "Value" }).fill("local");
  await page.getByRole("button", { name: "Create function" }).click();
  await expect(page.getByRole("heading", { level: 1, name: envFunctionName })).toBeVisible();

  await page.getByRole("tab", { name: "Configuration" }).click();
  await expect(page.getByRole("row", { name: /STAGE\s+local/ })).toBeVisible();

  await page.getByRole("button", { name: "Delete" }).first().click();
  await confirmDelete(page.getByRole("dialog"));
  await expect(page).toHaveURL(/\/lambda\/functions$/);
});

test("keeps the list filter and sort in the URL across a reload", async ({ page }) => {
  await page.goto("/lambda/functions");
  const search = page.getByRole("searchbox", { name: "Find functions by name" });
  const nameHeader = page.getByRole("columnheader", { name: "Function name" });

  await search.fill(functionName);
  await nameHeader.click();
  await expect(nameHeader).toHaveAttribute("aria-sort", "descending");
  await expect(page).toHaveURL(/[?&]desc=1/);

  await page.reload();
  await expect(search).toHaveValue(functionName);
  await expect(nameHeader).toHaveAttribute("aria-sort", "descending");
  await expect(page.getByRole("row", { name: new RegExp(functionName) })).toBeVisible();
});

test("switching tabs doesn't stack browser history", async ({ page }) => {
  await page.goto("/lambda/functions");
  await page.getByRole("searchbox").fill(functionName);
  await page.getByRole("link", { name: functionName, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: functionName })).toBeVisible();
  await page.getByRole("tab", { name: "Test" }).click();
  await expect(page).toHaveURL(/tab=test/);
  await page.getByRole("tab", { name: "Monitor" }).click();
  await expect(page).toHaveURL(/tab=monitor/);

  await page.goBack();
  await expect(page).toHaveURL(/\/lambda\/functions(\?|$)/);
  await expect(page.getByRole("heading", { level: 1, name: /^Functions/ })).toBeVisible();
});

test("delete the function", async ({ page }) => {
  await page.goto("/lambda/functions");
  await page.getByRole("searchbox").fill(functionName);
  await page
    .getByRole("row", { name: new RegExp(functionName) })
    .getByRole("checkbox")
    .click();
  await page.getByRole("button", { name: "Delete" }).click();
  const dialog = page.getByRole("dialog");
  const confirm = dialog.getByRole("textbox");
  if (await confirm.count())
    await confirm.fill((await confirm.getAttribute("placeholder")) ?? "confirm");
  await dialog.getByRole("button", { name: /Delete/ }).click();
  await expect(page.getByRole("row", { name: new RegExp(functionName) })).toHaveCount(0);
});
