import { join } from "node:path";
import { consoleConfig } from "../it/helpers.ts";
import { expect, test } from "../e2e/fixtures.ts";

// Each page runs on 4 viewports (projects ui-desktop / ui-laptop / ui-tablet / ui-phone)
const PAGES = [
  { slug: "home", path: "/" },
  { slug: "s3-buckets", path: "/s3/buckets" },
  { slug: "s3-create", path: "/s3/buckets/create" },
  { slug: "lambda-functions", path: "/lambda/functions" },
  { slug: "lambda-create", path: "/lambda/functions/create" },
  { slug: "dynamodb-tables", path: "/dynamodb/tables" },
  { slug: "dynamodb-create", path: "/dynamodb/tables/create" },
  { slug: "rds-databases", path: "/rds/databases" },
  { slug: "docdb-clusters", path: "/docdb/clusters" },
  { slug: "logs-groups", path: "/logs/groups" },
  { slug: "docdb-create", path: "/docdb/clusters/create" },
  { slug: "rds-create", path: "/rds/databases/create" },
  { slug: "ec2-instances", path: "/ec2/instances" },
  { slug: "ec2-launch", path: "/ec2/instances/launch" },
  { slug: "ecs-clusters", path: "/ecs/clusters" },
  { slug: "ecs-task-definitions", path: "/ecs/task-definitions" },
  { slug: "ecs-task-definition-create", path: "/ecs/task-definitions/create" },
  { slug: "sqs-queues", path: "/sqs/queues" },
  { slug: "sqs-create", path: "/sqs/queues/create" },
  { slug: "elasticache-clusters", path: "/elasticache/clusters" },
  { slug: "mq-brokers", path: "/mq/brokers" },
  { slug: "sns-sms", path: "/sns/sms" },
  { slug: "eventbridge-buses", path: "/eventbridge/buses" },
  { slug: "eventbridge-rules", path: "/eventbridge/rules" },
  { slug: "eventbridge-rule-create", path: "/eventbridge/rules/create" },
  { slug: "eventbridge-schedules", path: "/eventbridge/schedules" },
  { slug: "eventbridge-schedule-create", path: "/eventbridge/schedules/create" },
  { slug: "stepfunctions-state-machines", path: "/stepfunctions/statemachines" },
  { slug: "cloudformation-stacks", path: "/cloudformation/stacks" },
  { slug: "ses-mailbox", path: "/ses/mailbox" },
  { slug: "ses-identities", path: "/ses/identities" },
  { slug: "ses-templates", path: "/ses/templates" },
  { slug: "ses-configuration-sets", path: "/ses/configuration-sets" },
  { slug: "cognito-pools", path: "/cognito/user-pools" },
  { slug: "secretsmanager-secrets", path: "/secretsmanager/secrets" },
  { slug: "secretsmanager-create", path: "/secretsmanager/secrets/create" },
  { slug: "kinesis-streams", path: "/kinesis/streams" },
  { slug: "kinesis-create", path: "/kinesis/streams/create" },
  { slug: "kms-keys", path: "/kms/keys" },
  { slug: "kms-aws-keys", path: "/kms/aws-keys" },
  { slug: "kms-create", path: "/kms/keys/create" },
  { slug: "cloudfront-distributions", path: "/cloudfront/distributions" },
  { slug: "cloudfront-create", path: "/cloudfront/distributions/create" },
  { slug: "appsync-apis", path: "/appsync/apis" },
  { slug: "appsync-create", path: "/appsync/apis/create" },
  { slug: "ssm-parameters", path: "/ssm/parameters" },
  { slug: "ssm-parameters-path", path: "/ssm/parameters?path=%2F&recursive=1" },
  { slug: "ssm-create", path: "/ssm/parameters/create" },
  { slug: "apigateway-apis", path: "/apigateway/apis" },
];

// Cloudscape collapses the side navigation below this width (the console's PHONE_MAX_WIDTH_PX)
const PHONE_MAX_WIDTH_PX = 688;
const SIDEBAR_AUTO_CLOSE_MAX_WIDTH_PX = 1100;

// Aria snapshot line for an unnamed interactive element: "- button" or "- button [disabled]"
const UNNAMED_CONTROL =
  /^\s*- (button|link|checkbox|radio|textbox|combobox|searchbox|switch|tab)( \[[^\]"]*\])*:?$/;

for (const { slug, path } of PAGES) {
  test(`${slug}: layout, headings and names`, async ({ page }, testInfo) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await page.waitForLoadState("networkidle");

    const overflow = await page.evaluate(() => ({
      page: document.documentElement.scrollWidth,
      viewport: document.documentElement.clientWidth,
    }));
    expect.soft(overflow.page, "no horizontal scroll").toBeLessThanOrEqual(overflow.viewport + 1);

    expect.soft(await page.getByRole("heading", { level: 1 }).count(), "exactly one h1").toBe(1);
    expect.soft(await page.locator("html").getAttribute("lang"), "html lang").toBeTruthy();

    const snapshot = await page.locator("body").ariaSnapshot();
    const unnamed = snapshot.split("\n").filter((line) => UNNAMED_CONTROL.test(line));
    expect.soft(unnamed, "every control has an accessible name").toEqual([]);

    // Screenshots for visual UX review: results/screens/<viewport>/<page>.png
    await page.screenshot({
      path: join(
        testInfo.project.testDir,
        "..",
        "results",
        "screens",
        testInfo.project.name,
        `${slug}.png`,
      ),
      fullPage: true,
    });
  });
}

test("list search boxes have an accessible name", async ({ page }) => {
  await page.goto("/lambda/functions");
  await expect(page.getByRole("searchbox")).toHaveAttribute("aria-label", "Find functions by name");
});

test("side navigation fits the screen size", async ({ page }) => {
  await page.goto("/");
  const navigationLink = page
    .getByRole("navigation", { name: "Side navigation" })
    .getByRole("link", { name: "S3", exact: true });
  const width = page.viewportSize()!.width;
  if (width > SIDEBAR_AUTO_CLOSE_MAX_WIDTH_PX) {
    await expect(navigationLink).toBeVisible();
    return;
  }
  await expect(navigationLink).toBeHidden();
  await page.getByRole("button", { name: "Open side navigation" }).click();
  await navigationLink.click();
  await expect(page).toHaveURL(/\/s3\/buckets$/);
  if (width > PHONE_MAX_WIDTH_PX) await expect(navigationLink).toBeVisible();
});

test("the region chip switches the region, inside the More menu on phones", async ({ page }) => {
  const OTHER_REGION = "us-east-1";
  const { region: serverRegion } = await consoleConfig();
  test.skip(serverRegion === OTHER_REGION, "the console must run in another region");

  await page.goto("/sqs/queues");
  if (page.viewportSize()!.width > PHONE_MAX_WIDTH_PX) {
    await page.getByRole("button", { name: `Region: ${serverRegion}` }).click();
    await page.getByRole("menuitem", { name: OTHER_REGION, exact: true }).click();
    await expect(page.getByRole("button", { name: `Region: ${OTHER_REGION}` })).toBeVisible();
  } else {
    await expect(page.getByRole("button", { name: /^Region: / })).toBeHidden();
    await page.getByRole("button", { name: "More", exact: true }).click();
    await page.getByRole("button", { name: serverRegion, exact: true }).click();
    await page.getByRole("button", { name: "Region", exact: true }).click();
    await page.getByRole("button", { name: OTHER_REGION, exact: true }).click();
    await page.getByRole("button", { name: "More", exact: true }).click();
    await expect(page.getByRole("button", { name: OTHER_REGION, exact: true })).toBeVisible();
  }

  await expect(
    page.getByText(`Browsing ${OTHER_REGION}. Your app and the MCP server use ${serverRegion}.`),
  ).toBeVisible();
});

test("the help panel opens and closes without hiding the page", async ({ page }, testInfo) => {
  await page.goto("/sqs/queues");
  const heading = page.getByRole("heading", { level: 1, name: /^Queues/ });
  await expect(heading).toBeVisible();

  await page.getByRole("button", { name: "Open help panel" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Amazon SQS" })).toBeVisible();

  const overflow = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth,
    viewport: document.documentElement.clientWidth,
  }));
  expect.soft(overflow.page, "no horizontal scroll").toBeLessThanOrEqual(overflow.viewport + 1);

  await page.screenshot({
    path: join(
      testInfo.project.testDir,
      "..",
      "results",
      "screens",
      testInfo.project.name,
      "sqs-queues-help.png",
    ),
    fullPage: true,
  });

  await page.getByRole("button", { name: "Close help panel" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Amazon SQS" })).toBeHidden();
  await expect(heading).toBeVisible();
});
