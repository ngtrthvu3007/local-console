import { readFileSync } from "node:fs";
import {
  CreateBucketCommand,
  DeleteBucketCommand,
  DeleteObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import type { Page } from "@playwright/test";
import { consoleConfig, viaConsole } from "../it/helpers.ts";
import { expect, test, uniqueName } from "./fixtures.ts";

const FIXTURES = new URL("../../core/test/services/terraform/fixtures/", import.meta.url);
const fixture = (name: string) => readFileSync(new URL(name, FIXTURES), "utf8");

const fixtureText = fixture("terraform-1.17.2-state.json");
const stateFixture = JSON.parse(fixtureText);
const fixtureAssetsBucket: string = stateFixture.resources.find(
  (resource: { type: string }) => resource.type === "aws_s3_bucket",
).instances[0].attributes.bucket;
const assetsBucket = uniqueName("tf-assets");
const stateText = fixtureText.replaceAll(fixtureAssetsBucket, assetsBucket);
const lockFixtureText = fixture("terraform-1.17.2-lock.json");
const LOCK_ID: string = JSON.parse(lockFixtureText).ID;
const bucket = uniqueName("tf-state");
const APP_KEY = "app/terraform.tfstate";
const WORKSPACE_KEY = "env:/staging/app/terraform.tfstate";
const FRESH_KEY = "fresh/terraform.tfstate";
const LOCK_SUFFIX = ".tflock";
const SECRET = "s3cr3t-value";
const RESOURCE_REGION = "ap-southeast-1";
const OTHER_REGION = "us-east-1";

const objects: Record<string, string> = {
  [APP_KEY]: stateText,
  [`${APP_KEY}${LOCK_SUFFIX}`]: lockFixtureText,
  [WORKSPACE_KEY]: stateText,
  [`${FRESH_KEY}${LOCK_SUFFIX}`]: fixture("opentofu-1.13.11-lock-no-state.json"),
};

test.describe.configure({ mode: "serial" });

let s3: S3Client;

test.beforeAll(async () => {
  s3 = new S3Client({ ...viaConsole((await consoleConfig()).region), forcePathStyle: true });
  await s3.send(new CreateBucketCommand({ Bucket: bucket }));
  await s3.send(new CreateBucketCommand({ Bucket: assetsBucket }));
  for (const [Key, Body] of Object.entries(objects))
    await s3.send(new PutObjectCommand({ Bucket: bucket, Key, Body }));
});

test.afterAll(async () => {
  for (const Key of Object.keys(objects))
    await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key })).catch(() => undefined);
  await s3.send(new DeleteBucketCommand({ Bucket: bucket })).catch(() => undefined);
  await s3.send(new DeleteBucketCommand({ Bucket: assetsBucket })).catch(() => undefined);
});

const openList = async (page: Page) => {
  await page.goto("/terraform/states");
  await page.getByRole("searchbox").fill(bucket);
};

const rowOf = (page: Page, key: string) =>
  page.getByRole("row").filter({ has: page.getByRole("link", { name: key, exact: true }) });

test("list shows the locked state and the lock without a state", async ({ page }) => {
  await openList(page);
  await expect(rowOf(page, APP_KEY)).toContainText(/Locked by root@/);
  await expect(rowOf(page, FRESH_KEY)).toContainText("No state yet");
});

test("opens the workspace state", async ({ page }) => {
  await openList(page);
  await page.getByRole("link", { name: WORKSPACE_KEY }).click();
  await expect(page.getByRole("heading", { level: 1, name: WORKSPACE_KEY })).toBeVisible();
  await expect(page.getByText("Workspace staging")).toBeVisible();
});

test("state page shows tables and hides secrets", async ({ page }) => {
  await openList(page);
  await page.getByRole("link", { name: APP_KEY, exact: true }).click();
  for (const name of ["Resources", "Data sources", "Outputs"])
    await expect(page.getByRole("heading", { name: new RegExp(`^${name}`) })).toBeVisible();
  await expect(page.getByRole("row", { name: /^password/ })).toContainText("sensitive");
  await expect(page.locator("body")).not.toContainText(SECRET);
});

test("force unlock clears the lock", async ({ page }) => {
  await openList(page);
  await page.getByRole("link", { name: APP_KEY, exact: true }).click();
  await page.getByRole("button", { name: "Force unlock" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(LOCK_ID);
  await expect(dialog).toContainText("root@");
  await expect(dialog).toContainText("OperationTypeApply");
  await dialog.getByPlaceholder("delete").fill("delete");
  await dialog.getByRole("button", { name: "Force unlock" }).click();
  await expect(page.getByText("State is locked")).toHaveCount(0);

  await page.goto("/terraform/states");
  await page.getByRole("searchbox").fill(bucket);
  await expect(rowOf(page, APP_KEY)).not.toContainText(/Locked by/);
});

test("force unlock clears a lock without a state", async ({ page }) => {
  await openList(page);
  await page.getByRole("link", { name: FRESH_KEY, exact: true }).click();
  await page.getByRole("button", { name: "Force unlock" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByPlaceholder("delete").fill("delete");
  await dialog.getByRole("button", { name: "Force unlock" }).click();
  await expect(page.getByText("State is locked")).toHaveCount(0);
});

test("a link in another region switches the region and opens the page", async ({ page }) => {
  await page.goto("/terraform/states");
  const chip = page.getByRole("button", { name: /^Region: / });
  await chip.click();
  await page.getByRole("menuitem", { name: OTHER_REGION, exact: true }).click();
  await expect(chip).toHaveAccessibleName(`Region: ${OTHER_REGION}`);

  await openList(page);
  await page.getByRole("link", { name: APP_KEY, exact: true }).click();
  await page.getByRole("link", { name: new RegExp(assetsBucket) }).click();
  await expect(chip).toHaveAccessibleName(`Region: ${RESOURCE_REGION}`);
  await expect(page).toHaveURL(new RegExp(`/s3/buckets/${assetsBucket}`));
});
