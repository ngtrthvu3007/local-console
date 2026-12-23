import type { Page } from "@playwright/test";
import {
  BatchWriteItemCommand,
  CreateTableCommand,
  DeleteTableCommand,
  DescribeTableCommand,
  DescribeTimeToLiveCommand,
  DynamoDBClient,
  UpdateTimeToLiveCommand,
} from "@aws-sdk/client-dynamodb";
import { consoleConfig, viaConsole } from "../it/helpers.ts";
import { confirmDelete, expect, flash, test, uniqueName } from "./fixtures.ts";

const table = uniqueName("table");
const bulk = uniqueName("bulk");
const BULK_ITEMS = 30;
const BATCH_SIZE = 25;
const TTL_ATTRIBUTE = "expiresAt";

test.describe.configure({ mode: "serial" });

test("create a table with partition and sort key", async ({ page }) => {
  await page.goto("/dynamodb/tables/create");
  await page.getByRole("textbox", { name: "Table name" }).fill(table);
  await page.getByRole("textbox", { name: "Partition key name" }).fill("pk");
  await page.getByRole("textbox", { name: "Sort key name" }).fill("sk");
  await page.getByRole("button", { name: "Create table" }).click();
  await expect(page).toHaveURL(new RegExp(`/dynamodb/tables/${table}`));
  await expect(page.getByRole("heading", { level: 1, name: table })).toBeVisible();
});

test("create an item from JSON and find it again", async ({ page }) => {
  await page.goto(`/dynamodb/tables/${table}`);
  // An empty table has an extra Create item button in its empty state
  await page.getByRole("button", { name: "Create item" }).first().click();
  const dialog = page.getByRole("dialog");
  // The editor is Ace: type into its hidden textarea after clearing the sample
  const editor = dialog.locator(".ace_text-input");
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.press("Backspace");
  await editor.pressSequentially('{"pk": "user#1", "sk": "order#001", "status": "DONE"}');
  await dialog.getByRole("button", { name: /^(Create|Save)/ }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("row", { name: /user#1/ })).toBeVisible();
});

test("delete the table", async ({ page }) => {
  await page.goto("/dynamodb/tables");
  await page.getByRole("searchbox").fill(table);
  await page
    .getByRole("row", { name: new RegExp(table) })
    .getByRole("checkbox")
    .click();
  await page.getByRole("button", { name: "Delete" }).click();
  const dialog = page.getByRole("dialog");
  const confirm = dialog.getByRole("textbox");
  if (await confirm.count())
    await confirm.fill((await confirm.getAttribute("placeholder")) ?? "confirm");
  await dialog.getByRole("button", { name: /Delete/ }).click();
  await expect(page.getByRole("row", { name: new RegExp(table) })).toHaveCount(0);
});

async function deleteAllItems(page: Page, count: number) {
  await page.goto(`/dynamodb/tables/${bulk}`);
  await page.getByRole("button", { name: "Actions" }).click();
  await page.getByRole("menuitem", { name: "Delete all items" }).click();
  const dialog = page.getByRole("dialog");
  await confirmDelete(dialog);
  await expect(flash(page)).toContainText(`Deleted ${count} items`);
  await expect(dialog).toBeHidden();
  await expect(page.getByText("This table is empty.")).toBeVisible();
}

test("deletes all items and keeps the table", async ({ page }) => {
  const dynamodb = new DynamoDBClient(viaConsole((await consoleConfig()).region));

  await dynamodb.send(
    new CreateTableCommand({
      TableName: bulk,
      BillingMode: "PAY_PER_REQUEST",
      AttributeDefinitions: [
        { AttributeName: "pk", AttributeType: "S" },
        { AttributeName: "sk", AttributeType: "N" },
        { AttributeName: "status", AttributeType: "S" },
      ],
      KeySchema: [
        { AttributeName: "pk", KeyType: "HASH" },
        { AttributeName: "sk", KeyType: "RANGE" },
      ],
      GlobalSecondaryIndexes: [
        {
          IndexName: "by-status",
          KeySchema: [{ AttributeName: "status", KeyType: "HASH" }],
          Projection: { ProjectionType: "ALL" },
        },
      ],
      StreamSpecification: { StreamEnabled: true, StreamViewType: "NEW_AND_OLD_IMAGES" },
    }),
  );

  try {
    await dynamodb.send(
      new UpdateTimeToLiveCommand({
        TableName: bulk,
        TimeToLiveSpecification: { Enabled: true, AttributeName: TTL_ATTRIBUTE },
      }),
    );

    const items = Array.from({ length: BULK_ITEMS }, (_, index) => ({
      PutRequest: {
        Item: { pk: { S: `user#${index % 3}` }, sk: { N: String(index) }, status: { S: "NEW" } },
      },
    }));

    for (let start = 0; start < items.length; start += BATCH_SIZE)
      await dynamodb.send(
        new BatchWriteItemCommand({
          RequestItems: { [bulk]: items.slice(start, start + BATCH_SIZE) },
        }),
      );

    await deleteAllItems(page, BULK_ITEMS);
    const { Table } = await dynamodb.send(new DescribeTableCommand({ TableName: bulk }));
    expect(Table?.GlobalSecondaryIndexes?.map((index) => index.IndexName)).toEqual(["by-status"]);
    expect(Table?.StreamSpecification?.StreamEnabled).toBe(true);

    const { TimeToLiveDescription } = await dynamodb.send(
      new DescribeTimeToLiveCommand({ TableName: bulk }),
    );

    expect(TimeToLiveDescription?.TimeToLiveStatus).toBe("ENABLED");
    expect(TimeToLiveDescription?.AttributeName).toBe(TTL_ATTRIBUTE);

    await deleteAllItems(page, 0);
  } finally {
    await dynamodb.send(new DeleteTableCommand({ TableName: bulk })).catch(() => undefined);
  }
});

const wide = uniqueName("wide");
const WIDE_ITEMS = 120;
const WIDE_VIEWPORT = { width: 1920, height: 1080 };
const DEFAULT_MAX_CONTENT_WIDTH_PX = 1280;

const mainContentWidth = async (page: Page) =>
  (await page.locator("#main-content").boundingBox())?.width ?? 0;

test("items use the full width, load a chosen page size and remember hidden columns", async ({
  page,
}) => {
  const dynamodb = new DynamoDBClient(viaConsole((await consoleConfig()).region));

  await dynamodb.send(
    new CreateTableCommand({
      TableName: wide,
      BillingMode: "PAY_PER_REQUEST",
      AttributeDefinitions: [{ AttributeName: "pk", AttributeType: "S" }],
      KeySchema: [{ AttributeName: "pk", KeyType: "HASH" }],
    }),
  );

  try {
    const items = Array.from({ length: WIDE_ITEMS }, (_, index) => ({
      PutRequest: {
        Item: { pk: { S: `item#${index}` }, note: { S: "hello" }, size: { N: String(index) } },
      },
    }));

    for (let start = 0; start < items.length; start += BATCH_SIZE)
      await dynamodb.send(
        new BatchWriteItemCommand({
          RequestItems: { [wide]: items.slice(start, start + BATCH_SIZE) },
        }),
      );

    await page.setViewportSize(WIDE_VIEWPORT);
    await page.goto("/dynamodb/tables");
    await expect(page.getByRole("heading", { level: 1, name: /^Tables/ })).toBeVisible();
    expect(await mainContentWidth(page)).toBeLessThanOrEqual(DEFAULT_MAX_CONTENT_WIDTH_PX);

    await page.goto(`/dynamodb/tables/${wide}`);
    await expect(page.getByRole("heading", { name: "Items (25+)" })).toBeVisible();
    expect(await mainContentWidth(page)).toBeGreaterThan(DEFAULT_MAX_CONTENT_WIDTH_PX);

    await page.getByRole("button", { name: "Next page" }).click();
    await expect(page.getByRole("heading", { name: "Items (50+)" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Page 2" })).toHaveAttribute(
      "aria-current",
      "true",
    );

    const [loadedKey] = await page.getByRole("link", { name: /^item#/ }).allInnerTexts();
    await page.getByRole("searchbox", { name: "Find in loaded items" }).fill(loadedKey);
    await expect(page.getByRole("link", { name: loadedKey, exact: true })).toBeVisible();
    await page.getByRole("searchbox", { name: "Find in loaded items" }).fill("");

    await page.getByRole("button", { name: "Preferences" }).click();
    const preferences = page.getByRole("dialog", { name: "Preferences" });
    await preferences.getByText("200 items").click();
    await preferences.getByRole("switch", { name: "note" }).click();
    await preferences.getByRole("button", { name: "Confirm" }).click();

    const itemsHeading = page.getByRole("heading", { name: `Items (${WIDE_ITEMS})` });
    await expect(itemsHeading).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "note" })).toHaveCount(0);
    await expect(page.getByRole("columnheader", { name: "size" })).toBeVisible();

    await page.reload();
    await expect(itemsHeading).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "note" })).toHaveCount(0);
  } finally {
    await dynamodb.send(new DeleteTableCommand({ TableName: wide })).catch(() => undefined);
  }
});
