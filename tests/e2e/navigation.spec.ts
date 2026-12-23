import type { Page } from "@playwright/test";
import { CreateQueueCommand, DeleteQueueCommand, SQSClient } from "@aws-sdk/client-sqs";
import { consoleConfig, viaConsole } from "../it/helpers.ts";
import { expect, test, uniqueName } from "./fixtures.ts";

const sidebar = (page: Page) => page.getByRole("navigation", { name: "Side navigation" });

test("a pinned service stays in the sidebar after a reload, until it is unpinned", async ({
  page,
}) => {
  const kms = sidebar(page).getByRole("link", { name: "KMS", exact: true });
  await page.goto("/");
  await expect(sidebar(page).getByRole("link", { name: "SQS", exact: true })).toBeVisible();
  await expect(kms).toBeHidden();

  await page.goto("/kms/keys");
  await page.getByRole("button", { name: "Pin KMS to the sidebar" }).click();
  await page.goto("/");
  await expect(kms).toBeVisible();
  await page.reload();
  await expect(kms).toBeVisible();

  await page.goto("/kms/keys");
  await page.getByRole("button", { name: "Unpin KMS from the sidebar" }).click();
  await page.goto("/");
  await expect(sidebar(page).getByRole("link", { name: "SQS", exact: true })).toBeVisible();
  await expect(kms).toBeHidden();
});

test("a sidebar group stays as it was left after a reload, and opens for a page inside it", async ({
  page,
}) => {
  const security = sidebar(page).getByRole("button", { name: "Security & identity" });
  await page.goto("/");
  await expect(security).toHaveAttribute("aria-expanded", "false");

  await security.click();
  await expect(security).toHaveAttribute("aria-expanded", "true");
  await page.reload();
  await expect(security).toHaveAttribute("aria-expanded", "true");
  await security.click();
  await page.reload();
  await expect(security).toHaveAttribute("aria-expanded", "false");

  await page.goto("/kms/keys");
  await expect(security).toHaveAttribute("aria-expanded", "true");
  await page.goto("/");
  await expect(security).toHaveAttribute("aria-expanded", "false");
});

test("search finds a resource by part of its name and Enter opens it", async ({ page }) => {
  const sqs = new SQSClient(viaConsole((await consoleConfig()).region));
  const name = uniqueName("find");
  const { QueueUrl } = await sqs.send(new CreateQueueCommand({ QueueName: name }));

  try {
    await page.goto("/");
    const search = page.getByRole("combobox", { name: "Search services and resources" });
    await search.fill(name.slice("lc-e2e-".length));
    await expect(page.getByRole("option", { name: new RegExp(name) })).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/sqs/queues/${name}$`));
  } finally {
    await sqs.send(new DeleteQueueCommand({ QueueUrl }));
  }
});
