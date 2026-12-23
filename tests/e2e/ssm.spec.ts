import type { Page } from "@playwright/test";
import {
  DeleteParametersCommand,
  GetParameterCommand,
  PutParameterCommand,
  SSMClient,
} from "@aws-sdk/client-ssm";
import { consoleConfig, viaConsole } from "../it/helpers.ts";
import { expect, flash, test, uniqueName } from "./fixtures.ts";

// Path-style name to exercise ?name=. afterAll cleans up via the SDK

const root = `/${uniqueName("param")}`;
const host = `${root}/db-host`;
const password = `${root}/db-password`;
const flags = `${root}/feature-flags`;
const pem = `${root}/private-key`;
const PEM_VALUE = "-----BEGIN KEY-----\nabc\ndef\n-----END KEY-----";
const bulkRoot = `/${uniqueName("bulk")}`;
const TOO_LARGE_VALUE = 4097;
const BULK_COUNT = 12;
const bulk = Array.from({ length: BULK_COUNT }, (_, index) => `${bulkRoot}/p${index}`);
const pathRoot = `/${uniqueName("path")}`;
const PATH_COUNT = 3;
const underPath = Array.from({ length: PATH_COUNT }, (_, index) => `${pathRoot}/p${index}`);
const pathSecret = `${pathRoot}/secret`;
const pathNested = `${pathRoot}/nested/deep`;
const pathUrl = (path: string) => `/ssm/parameters?${new URLSearchParams({ path })}`;

test.describe.configure({ mode: "serial" });

let ssm: SSMClient;

test.beforeAll(async () => {
  ssm = new SSMClient(viaConsole((await consoleConfig()).region));
  for (const name of [...bulk, ...underPath, pathNested]) {
    await ssm.send(new PutParameterCommand({ Name: name, Value: "x", Type: "String" }));
  }
  await ssm.send(
    new PutParameterCommand({ Name: pathSecret, Value: "s3cret", Type: "SecureString" }),
  );
});

test.afterAll(async () => {
  const names = [host, password, flags, pem, ...bulk, ...underPath, pathSecret, pathNested];
  for (let start = 0; start < names.length; start += 10) {
    await ssm
      .send(new DeleteParametersCommand({ Names: names.slice(start, start + 10) }))
      .catch(() => undefined);
  }
});

const open = (page: Page, name: string) =>
  page.goto(`/ssm/parameters/detail?${new URLSearchParams({ name })}`);

async function create(page: Page, name: string, type: string, value: string) {
  await page.goto("/ssm/parameters");
  await page.getByRole("link", { name: "Create parameter" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill(name);
  await page.getByText(type, { exact: true }).click();
  await page.getByRole("textbox", { name: "Value", exact: true }).fill(value);
  await page.getByRole("button", { name: "Create parameter" }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

test("creates a String parameter", async ({ page }) => {
  await page.goto("/ssm/parameters");
  await expect(
    page.getByRole("link", { name: "Parameter Store", exact: true }).first(),
  ).toBeVisible();
  await create(page, host, "String", "localhost");
  await expect(page).toHaveURL(/\/ssm\/parameters\/detail\?name=/);
  await expect(page.getByText("localhost", { exact: true })).toBeVisible();
});

test("a SecureString is hidden until shown", async ({ page }) => {
  await create(page, password, "SecureString", "s3cret");
  await expect(page.getByText("s3cret")).toHaveCount(0);
  await page.getByRole("button", { name: "Show" }).click();
  await expect(page.getByText("s3cret", { exact: true })).toBeVisible();
});

test("a multi-line SecureString keeps its line breaks and is masked while typing", async ({
  page,
}) => {
  await page.goto("/ssm/parameters/create");
  await page.getByRole("textbox", { name: "Name" }).fill(pem);
  await page.getByText("SecureString", { exact: true }).click();
  const value = page.getByRole("textbox", { name: "Value", exact: true });
  await value.fill(PEM_VALUE);
  await expect(value).toHaveCSS("-webkit-text-security", "disc");
  await page.getByRole("checkbox", { name: "Show value" }).check();
  await expect(value).toHaveCSS("-webkit-text-security", "none");
  await page.getByRole("button", { name: "Create parameter" }).click();

  await expect(page.getByRole("heading", { level: 1, name: pem })).toBeVisible();
  const { Parameter } = await ssm.send(
    new GetParameterCommand({ Name: pem, WithDecryption: true }),
  );
  expect(Parameter?.Value).toBe(PEM_VALUE);
});

test("a StringList keeps its commas", async ({ page }) => {
  await create(page, flags, "StringList", "a,b,c");
  await expect(page.getByText("a,b,c", { exact: true })).toBeVisible();
});

test("edits a parameter; the name is locked", async ({ page }) => {
  await open(page, host);
  await page.getByRole("link", { name: "Edit" }).click();
  await expect(page.getByRole("textbox", { name: "Name" })).toHaveCount(0);
  await expect(page.getByText(host).first()).toBeVisible();
  await page.getByRole("textbox", { name: "Value", exact: true }).fill("db.local");
  await page.getByRole("button", { name: "Save", exact: true }).click();

  await expect(page.getByText("db.local", { exact: true })).toBeVisible();
  await expect(page.getByText(/^2 · /)).toBeVisible();
  const { Parameter } = await ssm.send(new GetParameterCommand({ Name: host }));
  expect(Parameter?.Version).toBe(2);
});

test("History lists every version, newest first", async ({ page }) => {
  await open(page, host);
  await page.getByRole("tab", { name: "History" }).click();
  await expect(page).toHaveURL(/tab=history/);

  const rows = page.getByRole("table").getByRole("row");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(1)).toContainText("2");
  await expect(rows.nth(1)).toContainText("db.local");
  await expect(rows.nth(2)).toContainText("1");
  await expect(rows.nth(2)).toContainText("localhost");
});

test("History hides a SecureString until shown", async ({ page }) => {
  await open(page, password);
  await page.getByRole("tab", { name: "History" }).click();
  const table = page.getByRole("table");
  await expect(table.getByRole("row")).toHaveCount(2);
  await expect(table.getByText("s3cret")).toHaveCount(0);
  await table.getByRole("button", { name: "Show" }).click();
  await expect(table.getByText("s3cret", { exact: true })).toBeVisible();
});

test("a name with / that doesn't start with / is rejected", async ({ page }) => {
  await page.goto("/ssm/parameters/create");
  await page.getByRole("textbox", { name: "Name" }).fill("app/dev");
  await page.getByRole("textbox", { name: "Value", exact: true }).fill("x");
  await page.getByRole("button", { name: "Create parameter" }).click();
  await expect(page.getByText("A name with / must start with /.")).toBeVisible();
});

test("a value over 4 KB is rejected", async ({ page }) => {
  await page.goto("/ssm/parameters/create");
  await page.getByRole("textbox", { name: "Name" }).fill(`${root}/too-big`);
  await page.getByRole("textbox", { name: "Value", exact: true }).fill("a".repeat(TOO_LARGE_VALUE));
  await page.getByRole("button", { name: "Create parameter" }).click();
  await expect(page.getByText("Use at most 4 KB: AWS refuses a bigger value.")).toBeVisible();
  await expect(page).toHaveURL(/\/ssm\/parameters\/create/);
});

test("deletes several parameters at once", async ({ page }) => {
  await page.goto("/ssm/parameters");
  await page.getByPlaceholder("Find parameters by name or path").fill(bulkRoot);
  await expect(page.getByRole("row")).toHaveCount(BULK_COUNT + 1);
  await page.getByRole("checkbox", { name: "Select all parameters" }).check();
  await page.getByRole("button", { name: "Delete" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox").fill("delete");
  await dialog.getByRole("button", { name: "Delete" }).click();

  await expect(flash(page)).toContainText(`Deleted ${BULK_COUNT} parameters`);
  await expect(page.getByText("No matches")).toBeVisible();
});

test("reads the parameters under a path with their values", async ({ page }) => {
  await page.goto(pathUrl(pathRoot));
  const table = page.getByRole("table");
  await expect(table.getByRole("row")).toHaveCount(PATH_COUNT + 2);
  await expect(table.getByRole("columnheader", { name: "Value" })).toBeVisible();
  await expect(table.getByText("s3cret")).toHaveCount(0);
  await table
    .getByRole("row", { name: new RegExp(pathSecret) })
    .getByRole("button", { name: "Show" })
    .click();
  await expect(table.getByText("s3cret", { exact: true })).toBeVisible();

  const subpaths = page.getByRole("checkbox", { name: "Include subpaths" });
  await subpaths.click();
  await expect(subpaths).toBeChecked();
  await expect(page).toHaveURL(/recursive=1/);
  await expect(table.getByRole("row")).toHaveCount(PATH_COUNT + 3);
});

test("a path without a leading / is explained and keeps the rows", async ({ page }) => {
  await page.goto(pathUrl(pathRoot));
  const rows = page.getByRole("table").getByRole("row");
  await expect(rows).toHaveCount(PATH_COUNT + 2);
  await page.getByRole("searchbox", { name: "Path", exact: true }).fill("app/dev");
  await expect(page.getByText("A path starts with /.")).toBeVisible();
  await expect(rows).toHaveCount(PATH_COUNT + 2);
});

test("deleting under a path stays on the path", async ({ page }) => {
  await page.goto(pathUrl(pathRoot));
  const table = page.getByRole("table");
  await table
    .getByRole("row", { name: new RegExp(underPath[0]) })
    .getByRole("checkbox")
    .check();
  await page.getByRole("button", { name: "Delete" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox").fill("delete");
  await dialog.getByRole("button", { name: "Delete" }).click();

  await expect(table.getByRole("row")).toHaveCount(PATH_COUNT + 1);
  await expect(page).toHaveURL(/path=/);
});

test("a path with no parameters says so", async ({ page }) => {
  const empty = `${pathRoot}/none`;
  await page.goto(pathUrl(empty));
  await expect(page.getByText(`No parameters under ${empty}.`)).toBeVisible();
});

test.describe("missing parameter", () => {
  test.use({ danglingProbes: true });

  test("an unknown parameter shows not found", async ({ page }) => {
    await open(page, "/lc-e2e-missing");
    await expect(page.getByText("Parameter /lc-e2e-missing not found")).toBeVisible();
    await expect(page.getByRole("link", { name: "View parameters" })).toBeVisible();
  });
});
