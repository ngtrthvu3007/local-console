import { PutVectorsCommand, S3VectorsClient } from "@aws-sdk/client-s3vectors";
import { createS3VectorsService } from "../../core/src/services/s3vectors/index.ts";
import { consoleConfig, viaConsole } from "../it/helpers.ts";
import { closePanel, confirmDelete, expect, flash, test, uniqueName } from "./fixtures.ts";

const bucket = uniqueName("vectors");
const index = "products";
const DIMENSION = 3;
const PATH_KEY = "docs/a b?c&d=1#é.md";
const TWIN_KEY = "twin";
const FAR_KEY = "far";
const VECTORS = [
  { key: PATH_KEY, values: [1, 2, 3], metadata: { source: "a.md" } },
  { key: TWIN_KEY, values: [1, 2, 3], metadata: { source: "b.md" } },
  { key: FAR_KEY, values: [-1, -2, -3], metadata: { source: "c.md" } },
];

test.describe.configure({ mode: "serial" });

let client: S3VectorsClient;

test.beforeAll(async () => {
  client = new S3VectorsClient(viaConsole((await consoleConfig()).region));
});

test.afterAll(async () => {
  const s3vectors = createS3VectorsService(client);
  if (await s3vectors.getBucket(bucket)) await s3vectors.deleteBucketsWithIndexes([bucket]);
});

test("create a vector bucket and an index", async ({ page }) => {
  await page.goto("/s3vectors/buckets");
  await page.getByRole("link", { name: "Create vector bucket" }).first().click();
  await page.getByRole("textbox", { name: "Vector bucket name" }).fill(bucket);
  await page.locator("form").getByRole("button", { name: "Create vector bucket" }).click();
  await expect(flash(page)).toContainText(`Created vector bucket ${bucket}`);
  await expect(page.getByRole("heading", { level: 1, name: bucket })).toBeVisible();

  await page.getByRole("link", { name: "Create index" }).first().click();
  const form = page.locator("form");
  await form.getByRole("textbox", { name: "Index name" }).fill(index);
  await form.getByRole("spinbutton", { name: "Dimension" }).fill(String(DIMENSION));
  await form.getByRole("radio", { name: "Euclidean" }).check();
  await form.getByRole("button", { name: "Create index" }).click();
  await expect(flash(page)).toContainText(`Created index ${index}`);

  await expect(page.getByRole("heading", { level: 1, name: index })).toBeVisible();
  await expect(page.getByText("Euclidean")).toBeVisible();
  await expect(page.getByText("No vectors", { exact: true })).toBeVisible();
});

test("open a vector whose key looks like a URL, and find similar ones", async ({ page }) => {
  await client.send(
    new PutVectorsCommand({
      vectorBucketName: bucket,
      indexName: index,
      vectors: VECTORS.map(({ key, values, metadata }) => ({
        key,
        data: { float32: values },
        metadata,
      })),
    }),
  );
  await page.goto(`/s3vectors/buckets/${bucket}/indexes/${index}`);
  await page.getByRole("link", { name: PATH_KEY }).click();
  const metadata = page.getByRole("region", { name: "Metadata" });
  await expect(metadata).toContainText('"source": "a.md"');
  await expect(page.getByRole("region", { name: "Values" })).toContainText("[1,2,3]");
  await page.reload();
  await expect(metadata).toContainText('"source": "a.md"');

  await closePanel(page);
  await page.getByRole("row", { name: PATH_KEY }).getByRole("radio").click();
  await page.getByRole("button", { name: "Find similar" }).click();
  const similar = page.getByRole("dialog", { name: `Vectors similar to ${PATH_KEY}` });
  const rows = similar.locator("tbody tr");
  await expect(rows).toHaveCount(VECTORS.length - 1);
  await expect(rows.first()).toContainText(TWIN_KEY);
  await expect(rows.first()).toContainText("0.0000");
  await expect(rows.last()).toContainText(FAR_KEY);
});

test("delete a vector, then the bucket with its index", async ({ page }) => {
  await page.goto(`/s3vectors/buckets/${bucket}/indexes/${index}`);
  const vector = page.getByRole("row", { name: FAR_KEY });
  await vector.getByRole("radio").click();
  await page.getByRole("button", { name: "Delete", exact: true }).last().click();
  await confirmDelete(page.getByRole("dialog"));
  await expect(flash(page)).toContainText("Deleted 1 vector");
  await expect(vector).toHaveCount(0);
  await expect(page.getByRole("row", { name: TWIN_KEY })).toBeVisible();

  await page.goto("/s3vectors/buckets");
  const row = page.getByRole("row", { name: bucket });
  await row.getByRole("checkbox").click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await confirmDelete(page.getByRole("dialog"));
  await expect(flash(page)).toContainText("Deleted 1 vector bucket");
  await expect(row).toHaveCount(0);
});
