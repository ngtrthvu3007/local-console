import {
  CognitoIdentityProviderClient,
  CreateUserPoolCommand,
  DeleteUserPoolCommand,
  DescribeUserPoolCommand,
  ListUsersCommand,
} from "@aws-sdk/client-cognito-identity-provider";
import {
  CloudFormationClient,
  CreateStackCommand,
  DeleteStackCommand,
  ListStackResourcesCommand,
} from "@aws-sdk/client-cloudformation";
import { DeleteFunctionCommand, LambdaClient } from "@aws-sdk/client-lambda";
import { consoleConfig, createTestFunction, deleteMails, viaConsole } from "../it/helpers.ts";
import { LAMBDA_ROLE, choose, expect, test, uniqueName } from "./fixtures.ts";

// The tests build on each other with the same pool and function

const fn = uniqueName("presignup");
const pool = uniqueName("pool");
const stack = uniqueName("pool-stack");
const stackPool = uniqueName("stack-pool");
const okEmail = `${uniqueName("user")}@example.com`;
const BLOCKED_EMAIL = "blocked@example.com";
const BLOCKED_MESSAGE = "Blocked by pre sign-up";
const TEMPORARY_PASSWORD = "Temp-Passw0rd!";

const HANDLER = `export const handler = async (event) => {
  if ((event.request.userAttributes.email ?? "").startsWith("blocked")) throw new Error("${BLOCKED_MESSAGE}");
  return event;
};`;

let lambda: LambdaClient;
let cognito: CognitoIdentityProviderClient;
let poolId = "";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const config = viaConsole((await consoleConfig()).region);
  lambda = new LambdaClient(config);
  cognito = new CognitoIdentityProviderClient(config);

  await createTestFunction(lambda, { name: fn, source: HANDLER, role: LAMBDA_ROLE });

  const created = await cognito.send(
    new CreateUserPoolCommand({
      PoolName: pool,
      UsernameAttributes: ["email"],
      AutoVerifiedAttributes: ["email"],
    }),
  );

  poolId = created.UserPool?.Id ?? "";
});

test.afterAll(async () => {
  await cognito.send(new DeleteUserPoolCommand({ UserPoolId: poolId })).catch(() => undefined);
  await lambda.send(new DeleteFunctionCommand({ FunctionName: fn })).catch(() => undefined);

  // Invite mails stay in Floci's SES mailbox unless deleted
  await deleteMails((mail) => mail.Destination?.ToAddresses?.includes(okEmail) ?? false);
});

test("a Pre sign-up trigger set on the pool shows on the function page and links back", async ({
  page,
}) => {
  await page.goto(`/cognito/user-pools/${poolId}?tab=triggers`);
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await choose(page, dialog, /Pre sign-up/, { name: fn });
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("link", { name: fn })).toBeVisible();

  const { UserPool } = await cognito.send(new DescribeUserPoolCommand({ UserPoolId: poolId }));
  expect(UserPool?.LambdaConfig?.PreSignUp).toMatch(new RegExp(`:function:${fn}$`));

  await page.goto(`/lambda/functions/${fn}?tab=triggers`);
  const row = page.getByRole("row").filter({ hasText: pool });
  await expect(row).toContainText("Cognito");
  await expect(row).toContainText("Pre sign-up");
  await row.getByRole("link", { name: pool }).click();
  await expect(page).toHaveURL(new RegExp(`/cognito/user-pools/${poolId}\\?tab=triggers`));
});

test.describe("errors the trigger causes", () => {
  // A blocking trigger and a deleted function both make /aws/ requests return 400 / 404
  test.use({ danglingProbes: true });

  test("the trigger rejects a user in the form; an accepted user's invitation is in the SES mailbox", async ({
    page,
  }) => {
    await page.goto(`/cognito/user-pools/${poolId}`);
    await page.getByRole("button", { name: "Create user" }).first().click();
    let dialog = page.getByRole("dialog");
    await dialog.getByRole("textbox", { name: "Email" }).fill(BLOCKED_EMAIL);
    await dialog.getByRole("textbox", { name: "Temporary password" }).fill(TEMPORARY_PASSWORD);
    await dialog.getByRole("button", { name: "Create user" }).click();
    await expect(page.getByText(BLOCKED_MESSAGE).first()).toBeVisible();
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Create user" }).first().click();
    dialog = page.getByRole("dialog");
    await dialog.getByRole("textbox", { name: "Email" }).fill(okEmail);
    await dialog.getByRole("textbox", { name: "Temporary password" }).fill(TEMPORARY_PASSWORD);
    await dialog.getByLabel(/Send invitation/).check();
    await dialog.getByRole("button", { name: "Create user" }).click();
    await expect(dialog).toBeHidden();

    const { Users = [] } = await cognito.send(new ListUsersCommand({ UserPoolId: poolId }));
    expect(Users).toHaveLength(1);

    await page.goto(
      `/cognito/user-pools/${poolId}/users/${encodeURIComponent(Users[0]?.Username ?? "")}`,
    );

    await page.getByRole("link", { name: "View emails" }).click();

    await expect(page).toHaveURL(
      new RegExp(`/ses/mailbox\\?search=${encodeURIComponent(okEmail)}`),
    );

    await expect(page.getByText(okEmail).first()).toBeVisible();
  });

  test("deleting the trigger function warns that sign-ups in the pool would fail", async ({
    page,
  }) => {
    await page.goto(`/lambda/functions/${fn}`);
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    const dialog = page.getByRole("dialog");
    const warning = dialog.getByText(/Cognito user pools call/);

    await expect(warning).toContainText(pool);
    await expect(warning).toContainText("Pre sign-up");
    await expect(warning).toContainText("Sign-ups and sign-ins");
    await dialog.getByRole("button", { name: "Cancel" }).click();
  });

  test("a deleted trigger function shows as not found on the pool", async ({ page }) => {
    await lambda.send(new DeleteFunctionCommand({ FunctionName: fn }));
    await page.goto(`/cognito/user-pools/${poolId}?tab=triggers`);
    await expect(page.getByText(`${fn} (not found)`)).toBeVisible();
  });
});

test("a user pool made by a stack links to its page, which links back to the stack", async ({
  page,
}) => {
  const cloudformation = new CloudFormationClient(viaConsole((await consoleConfig()).region));

  try {
    // Floci runs CreateStack synchronously
    await cloudformation.send(
      new CreateStackCommand({
        StackName: stack,
        TemplateBody: JSON.stringify({
          Resources: {
            Pool: { Type: "AWS::Cognito::UserPool", Properties: { UserPoolName: stackPool } },
          },
        }),
      }),
    );

    const { StackResourceSummaries = [] } = await cloudformation.send(
      new ListStackResourcesCommand({ StackName: stack }),
    );

    const stackPoolId = StackResourceSummaries[0]?.PhysicalResourceId ?? "";

    await page.goto(`/cloudformation/stacks/${stack}?tab=resources`);
    await page.getByRole("link", { name: stackPoolId }).click();
    await expect(page.getByRole("heading", { level: 1, name: stackPool })).toBeVisible();
    await page.getByRole("link", { name: stack }).click();
    await expect(page).toHaveURL(new RegExp(`/cloudformation/stacks/${stack}`));
  } finally {
    await cloudformation.send(new DeleteStackCommand({ StackName: stack })).catch(() => undefined);
  }
});
