import { CloudWatchLogsClient, DeleteLogGroupCommand } from "@aws-sdk/client-cloudwatch-logs";
import { DeleteFunctionCommand, LambdaClient } from "@aws-sdk/client-lambda";
import {
  CreateReplicationGroupCommand,
  DeleteReplicationGroupCommand,
  ElastiCacheClient,
} from "@aws-sdk/client-elasticache";
import { CreateQueueCommand, DeleteQueueCommand, SQSClient } from "@aws-sdk/client-sqs";
import type { Page } from "@playwright/test";
import { consoleConfig, createTestFunction, viaConsole } from "../it/helpers.ts";
import { expect, setEditor, test, uniqueName } from "./fixtures.ts";

const OTHER_REGION = "us-east-1";
const QUIET_REGION = "sa-east-1";
const queue = uniqueName("region");

const MAIN_LISTS = [
  "/lambda/functions",
  "/apigateway/apis",
  "/ec2/instances",
  "/ecs/clusters",
  "/dynamodb/tables",
  "/rds/databases",
  "/docdb/clusters",
  "/sqs/queues",
  "/sns/topics",
  "/kinesis/streams",
  "/appsync/apis",
  "/stepfunctions/statemachines",
  "/cloudformation/stacks",
  "/logs/groups",
  "/elasticache/clusters",
  "/mq/brokers",
  "/ses/mailbox",
  "/cognito/user-pools",
  "/secretsmanager/secrets",
  "/kms/keys",
  "/ssm/parameters",
];

let serverRegion: string;
let sqs: SQSClient;
let queueUrl: string | undefined;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  serverRegion = (await consoleConfig()).region;
  sqs = new SQSClient(viaConsole(OTHER_REGION));
  queueUrl = (await sqs.send(new CreateQueueCommand({ QueueName: queue }))).QueueUrl;
});

test.afterAll(async () => {
  await sqs.send(new DeleteQueueCommand({ QueueUrl: queueUrl })).catch(() => undefined);
});

test.beforeEach(() => {
  test.skip(
    [OTHER_REGION, QUIET_REGION].includes(serverRegion),
    "the console must run in another region",
  );
});

const regionChip = (page: Page) => page.getByRole("button", { name: /^Region: / });

async function chooseRegion(page: Page, region: string) {
  await regionChip(page).click();
  await page.getByRole("menuitem", { name: region, exact: true }).click();
  await expect(regionChip(page)).toHaveAccessibleName(`Region: ${region}`);
}

async function resetRegion(page: Page) {
  await regionChip(page).click();
  await page.getByRole("menuitem", { name: `Reset to AWS_REGION (${serverRegion})` }).click();
  await expect(regionChip(page)).toHaveAccessibleName(`Region: ${serverRegion}`);
}

test("an empty list finds the queue in another region and switches to it", async ({ page }) => {
  await page.goto("/sqs/queues");
  await chooseRegion(page, QUIET_REGION);
  await expect(
    page.getByText(`Browsing ${QUIET_REGION}. Your app and the MCP server use ${serverRegion}.`),
  ).toBeVisible();
  await expect(page.getByText("No queues")).toBeVisible();
  await expect(page.getByText(new RegExp(`Found \\d+ queues? in ${OTHER_REGION}`))).toBeVisible();

  await page.getByRole("button", { name: `Switch to ${OTHER_REGION}` }).click();
  await expect(page.getByRole("link", { name: queue })).toBeVisible();
  await expect(regionChip(page)).toHaveAccessibleName(`Region: ${OTHER_REGION}`);

  await page.reload();
  await expect(page.getByRole("link", { name: queue })).toBeVisible();
  await expect(regionChip(page)).toHaveAccessibleName(`Region: ${OTHER_REGION}`);

  await resetRegion(page);
  await expect(page.getByText(/^Browsing /)).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: /^Queues/ })).toBeVisible();
  await expect(page.getByRole("link", { name: queue })).toHaveCount(0);
});

test("every main list looks in other regions without errors", async ({ page }) => {
  await page.goto("/");
  await chooseRegion(page, QUIET_REGION);
  for (const path of MAIN_LISTS) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.waitForLoadState("networkidle");
  }
});

test.describe("an open queue page", () => {
  test.use({ danglingProbes: true });

  test("doesn't keep the old region's data after switching", async ({ page }) => {
    await page.goto("/sqs/queues");
    await chooseRegion(page, OTHER_REGION);
    await page.getByRole("link", { name: queue }).click();
    await expect(page.getByRole("heading", { level: 1, name: queue })).toBeVisible();

    await resetRegion(page);
    await expect(
      page.getByRole("heading", { level: 1, name: `Queue ${queue} not found` }),
    ).toBeVisible();
  });
});

test.describe("ElastiCache keys", () => {
  const cluster = uniqueName("region-cache");
  const key = `${cluster}:greeting`;
  const engineLogGroup = `/aws/elasticache/cluster/${cluster}/engine-log`;
  let elastiCache: ElastiCacheClient;

  test.beforeAll(async () => {
    elastiCache = new ElastiCacheClient(viaConsole(OTHER_REGION));
    await elastiCache.send(
      new CreateReplicationGroupCommand({
        ReplicationGroupId: cluster,
        ReplicationGroupDescription: cluster,
        Engine: "valkey",
      }),
    );
  });

  test.afterAll(async () => {
    await elastiCache
      .send(new DeleteReplicationGroupCommand({ ReplicationGroupId: cluster }))
      .catch(() => undefined);
    await new CloudWatchLogsClient(viaConsole(OTHER_REGION))
      .send(new DeleteLogGroupCommand({ logGroupName: engineLogGroup }))
      .catch(() => undefined);
  });

  test("read and write keys of a cluster in the chosen region", async ({ page }) => {
    await page.goto("/elasticache/clusters");
    await chooseRegion(page, OTHER_REGION);
    await page.goto(`/elasticache/clusters/${cluster}`);
    await expect(page.getByRole("button", { name: "Create key" }).first()).toBeEnabled({
      timeout: 120_000,
    });

    await page.getByRole("button", { name: "Create key" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("textbox", { name: "Key" }).fill(key);
    await dialog.locator(".ace_text-input").fill("hello");
    await dialog.getByRole("button", { name: "Create key" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("link", { name: key })).toBeVisible();

    await resetRegion(page);
  });
});

test.describe("undeployed Lambda code", () => {
  test.use({ danglingProbes: true });

  const functionName = uniqueName("region-fn");
  const editedSource = "exports.handler = async () => 'edited';";
  let lambda: LambdaClient;

  test.beforeAll(async () => {
    lambda = new LambdaClient(viaConsole(serverRegion));
    await createTestFunction(lambda, {
      name: functionName,
      source: "exports.handler = async () => 'original';",
    });
  });

  test.afterAll(async () => {
    await lambda
      .send(new DeleteFunctionCommand({ FunctionName: functionName }))
      .catch(() => undefined);
  });

  test("asks before switching region and keeps the edit on cancel", async ({ page }) => {
    await page.goto(`/lambda/functions/${functionName}`);
    await expect(page.locator(".ace_content").first()).toContainText("original");
    await setEditor(page, editedSource);

    await regionChip(page).click();
    await page.getByRole("menuitem", { name: OTHER_REGION, exact: true }).click();
    const leave = page.getByRole("dialog");
    await expect(leave).toContainText("Leave this page?");
    await leave.getByRole("button", { name: "Cancel" }).click();
    await expect(leave).toBeHidden();
    await expect(regionChip(page)).toHaveAccessibleName(`Region: ${serverRegion}`);
    await expect(page.locator(".ace_content").first()).toContainText("edited");

    await regionChip(page).click();
    await page.getByRole("menuitem", { name: OTHER_REGION, exact: true }).click();
    await leave.getByRole("button", { name: "Leave" }).click();
    await expect(regionChip(page)).toHaveAccessibleName(`Region: ${OTHER_REGION}`);
    await expect(
      page.getByRole("heading", { level: 1, name: `Function ${functionName} not found` }),
    ).toBeVisible();

    await resetRegion(page);
  });
});
