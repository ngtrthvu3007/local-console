import {
  DeleteQueueCommand,
  GetQueueAttributesCommand,
  GetQueueUrlCommand,
  SendMessageBatchCommand,
  SQSClient,
} from "@aws-sdk/client-sqs";
import {
  CreateTopicCommand,
  DeleteTopicCommand,
  PublishCommand,
  SNSClient,
  SubscribeCommand,
} from "@aws-sdk/client-sns";
import { consoleConfig, createTestQueue, viaConsole } from "../it/helpers.ts";
import { expect, flash, test, uniqueName } from "./fixtures.ts";

const queue = uniqueName("queue");
const topic = uniqueName("topic");
const SNS_MESSAGE = "lc-e2e sns message";

test.describe.configure({ mode: "serial" });

test("create a standard queue", async ({ page }) => {
  await page.goto("/sqs/queues/create");
  await page.getByRole("textbox", { name: "Name" }).fill(queue);
  await page.getByRole("button", { name: "Create queue" }).click();
  await expect(page).toHaveURL(new RegExp(`/sqs/queues/${queue}`));
  await expect(page.getByRole("heading", { level: 1, name: queue })).toBeVisible();
});

test("blocks a duplicate queue name instead of creating it", async ({ page }) => {
  await page.goto("/sqs/queues/create");
  await page.getByRole("textbox", { name: "Name" }).fill(queue);
  await page.getByRole("button", { name: "Create queue" }).click();

  await expect(page.getByText(`A queue named ${queue} already exists.`)).toBeVisible();
  await expect(page).toHaveURL(/\/sqs\/queues\/create$/);
  await expect(flash(page).getByText("Created")).toHaveCount(0);
  await page.getByRole("link", { name: "Open the existing queue" }).click();
  await expect(page.getByRole("heading", { level: 1, name: queue })).toBeVisible();
});

test("send a message and peek it without consuming", async ({ page }) => {
  await page.goto(`/sqs/queues/${queue}`);
  await page.getByRole("button", { name: "Send message" }).click();
  const dialog = page.getByRole("dialog");
  // The editor is Ace: type into its hidden textarea
  await dialog.locator(".ace_text-input").focus();
  await page.keyboard.type('{"orderId": 42}');
  await dialog.getByRole("button", { name: "Send" }).click();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByRole("row", { name: /orderId/ })).toBeVisible();
});

test("poll the message and delete it", async ({ page }) => {
  await page.goto(`/sqs/queues/${queue}`);
  await page.getByRole("button", { name: "Poll for messages" }).click();
  const dialog = page.getByRole("dialog");
  const row = dialog.getByRole("row", { name: /orderId/ });
  await expect(row).toBeVisible();
  await row.getByRole("checkbox").click();
  await dialog.getByRole("button", { name: "Delete" }).click();
  await expect(row).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("shows the message inside an SNS envelope, with the envelope on demand", async ({ page }) => {
  const config = viaConsole((await consoleConfig()).region);
  const sqs = new SQSClient(config);
  const sns = new SNSClient(config);
  const { QueueUrl } = await sqs.send(new GetQueueUrlCommand({ QueueName: queue }));
  const { Attributes } = await sqs.send(
    new GetQueueAttributesCommand({ QueueUrl, AttributeNames: ["QueueArn"] }),
  );
  const { TopicArn } = await sns.send(new CreateTopicCommand({ Name: topic }));

  try {
    await sns.send(
      new SubscribeCommand({ TopicArn, Protocol: "sqs", Endpoint: Attributes?.QueueArn }),
    );
    await sns.send(new PublishCommand({ TopicArn, Message: SNS_MESSAGE }));

    await page.goto(`/sqs/queues/${queue}`);
    const row = page.getByRole("row", { name: new RegExp(SNS_MESSAGE) });
    await expect(async () => {
      await page.getByRole("button", { name: "Refresh" }).click();
      await expect(row).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    await expect(row.getByText("SNS", { exact: true })).toBeVisible();
    await expect(row).not.toContainText("TopicArn");

    await row.getByRole("link").first().click();
    const envelope = page.getByText(/"TopicArn"/);
    await expect(page.getByText(`From topic ${topic}`)).toBeVisible();
    await expect(envelope).toHaveCount(0);
    await page.getByText("Show SNS envelope").click();
    await expect(envelope).toBeVisible();
  } finally {
    await sns.send(new DeleteTopicCommand({ TopicArn })).catch(() => undefined);
  }
});

test("delete the queue", async ({ page }) => {
  await page.goto("/sqs/queues");
  await page.getByRole("searchbox").fill(queue);
  await page
    .getByRole("row", { name: new RegExp(queue) })
    .getByRole("checkbox")
    .click();
  await page.getByRole("button", { name: "Delete" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox").fill("delete");
  await dialog.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("row", { name: new RegExp(queue) })).toHaveCount(0);
});

test("pages peeked messages and remembers the page size", async ({ page }) => {
  const MESSAGE_COUNT = 60;
  const BATCH_SIZE = 10;
  const sqs = new SQSClient(viaConsole((await consoleConfig()).region));
  const pagedQueue = uniqueName("paged");
  const { url } = await createTestQueue(sqs, pagedQueue);

  try {
    for (let start = 0; start < MESSAGE_COUNT; start += BATCH_SIZE)
      await sqs.send(
        new SendMessageBatchCommand({
          QueueUrl: url,
          Entries: Array.from({ length: BATCH_SIZE }, (_, index) => ({
            Id: String(index),
            MessageBody: `message ${start + index}`,
          })),
        }),
      );

    await page.goto(`/sqs/queues/${pagedQueue}`);
    await expect(page.getByRole("heading", { name: `Messages (${MESSAGE_COUNT})` })).toBeVisible();
    const nextPage = page.getByRole("button", { name: "Next page" });
    await expect(nextPage).toBeEnabled();
    await nextPage.click();
    await expect(nextPage).toBeDisabled();

    await page.getByRole("button", { name: "Preferences" }).click();
    const preferences = page.getByRole("dialog", { name: "Preferences" });
    await preferences.getByText("100 items").click();
    await preferences.getByRole("button", { name: "Confirm" }).click();
    await expect(page.getByRole("button", { name: "Previous page" })).toBeDisabled();
    await expect(nextPage).toBeDisabled();

    await page.reload();
    await expect(page.getByRole("heading", { name: `Messages (${MESSAGE_COUNT})` })).toBeVisible();
    await expect(nextPage).toBeDisabled();
  } finally {
    await sqs.send(new DeleteQueueCommand({ QueueUrl: url })).catch(() => undefined);
  }
});
