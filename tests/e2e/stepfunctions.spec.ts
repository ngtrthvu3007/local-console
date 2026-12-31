import type { Page } from "@playwright/test";
import {
  CreateStateMachineCommand,
  DeleteStateMachineCommand,
  SFNClient,
} from "@aws-sdk/client-sfn";
import {
  CreateQueueCommand,
  DeleteQueueCommand,
  GetQueueUrlCommand,
  SQSClient,
} from "@aws-sdk/client-sqs";
import {
  DeleteRuleCommand,
  EventBridgeClient,
  PutRuleCommand,
  RemoveTargetsCommand,
} from "@aws-sdk/client-eventbridge";
import { ACCOUNT_ID, branchingFlow, consoleConfig, viaConsole } from "../it/helpers.ts";
import { choose, confirmDelete, expect, flash, setEditor, test, uniqueName } from "./fixtures.ts";

const flow = uniqueName("flow");
const waiter = uniqueName("wait");
const queue = uniqueName("queue");
const rule = uniqueName("rule");
const created = uniqueName("created");
const TOO_LARGE_INPUT_CHARS = 256 * 1024 + 1;

test.describe.configure({ mode: "serial" });

let sfn: SFNClient;
let sqs: SQSClient;
let events: EventBridgeClient;
let region: string;

test.beforeAll(async () => {
  ({ region } = await consoleConfig());
  sfn = new SFNClient(viaConsole(region));
  sqs = new SQSClient(viaConsole(region));
  events = new EventBridgeClient(viaConsole(region));
  const { QueueUrl } = await sqs.send(new CreateQueueCommand({ QueueName: queue }));
  const roleArn = `arn:aws:iam::${ACCOUNT_ID}:role/lc-e2e-sfn`;

  await sfn.send(
    new CreateStateMachineCommand({
      name: flow,
      roleArn,
      definition: JSON.stringify(branchingFlow(QueueUrl)),
    }),
  );
  await sfn.send(
    new CreateStateMachineCommand({
      name: waiter,
      roleArn,
      definition: JSON.stringify({
        StartAt: "Pause",
        States: { Pause: { Type: "Wait", Seconds: 25, End: true } },
      }),
    }),
  );
});

test.afterAll(async () => {
  for (const name of [flow, waiter, created]) {
    await sfn
      .send(
        new DeleteStateMachineCommand({
          stateMachineArn: `arn:aws:states:${region}:${ACCOUNT_ID}:stateMachine:${name}`,
        }),
      )
      .catch(() => {});
  }
  await events
    .send(new RemoveTargetsCommand({ Rule: rule, Ids: ["stepfunctions-" + flow] }))
    .catch(() => {});
  await events.send(new DeleteRuleCommand({ Name: rule })).catch(() => {});
  const { QueueUrl } = await sqs.send(new GetQueueUrlCommand({ QueueName: queue }));
  await sqs.send(new DeleteQueueCommand({ QueueUrl }));
});

async function startExecution(page: Page, input: object) {
  await page.getByRole("button", { name: "Start execution" }).first().click();
  const dialog = page.getByRole("dialog");
  await setEditor(page, JSON.stringify(input));
  await dialog.getByRole("button", { name: "Start execution" }).click();
  await expect(flash(page)).toContainText("Started execution");
}

test("the state machine is listed and opens with its executions and definition", async ({
  page,
}) => {
  await page.goto("/stepfunctions/statemachines");
  await page.getByPlaceholder("Find state machines by name").fill(flow);
  await page.getByRole("link", { name: flow }).click();
  await expect(page.getByRole("heading", { level: 1, name: flow })).toBeVisible();
  await expect(page.getByText("No executions")).toBeVisible();

  await page.getByRole("tab", { name: "Definition" }).click();
  await expect(page.getByText('"StartAt": "Check"')).toBeVisible();
});

test("a run shows every step, nests branches and iterations, and opens a step", async ({
  page,
}) => {
  await page.goto(`/stepfunctions/statemachines/${flow}`);
  await startExecution(page, { n: 5, msg: "from-e2e", items: [1, 2] });

  await expect(page.getByText("Succeeded").first()).toBeVisible();
  for (const step of ["Check", "Send", "Par", "First", "Second", "Each", "Item", "Done"]) {
    await expect(page.getByRole("link", { name: step, exact: true }).first()).toBeVisible();
  }
  await expect(page.getByText("Branch: First")).toBeVisible();
  await expect(page.getByText("Iteration #1")).toBeVisible();
  await expect(page.getByRole("link", { name: queue })).toBeVisible();

  await page.getByRole("link", { name: "Send", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Parameters" })).toBeVisible();
  await expect(page.getByText('"MessageBody": "from-e2e"')).toBeVisible();
  await expect(page.getByRole("heading", { name: "Input" }).nth(1)).toBeVisible();
  await expect(
    page.getByText('"msg": "hello"').or(page.getByText('"msg": "from-e2e"')).first(),
  ).toBeVisible();
});

test("a failed run shows error and cause, and the failing step", async ({ page }) => {
  await page.goto(`/stepfunctions/statemachines/${flow}`);
  await startExecution(page, { n: 0 });

  await expect(page.getByText("TooSmall").first()).toBeVisible();
  await expect(page.getByText("n must be above 1").first()).toBeVisible();
  await expect(page.getByText("Failed").first()).toBeVisible();

  await page.getByRole("link", { name: "Reject", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Error" })).toBeVisible();
});

test("the Status filter narrows the executions list", async ({ page }) => {
  await page.goto(`/stepfunctions/statemachines/${flow}`);
  // Count in the table only: the filter also shows "Failed" once selected
  const rows = page.locator("table");
  // Two runs from earlier tests: one Succeeded, one Failed
  await expect(rows.getByText("Succeeded", { exact: true })).toHaveCount(1);
  await expect(rows.getByText("Failed", { exact: true })).toHaveCount(1);

  await page.getByRole("button", { name: /Status/ }).click();
  await page.getByRole("option", { name: "Failed" }).click();
  await expect(rows.getByText("Succeeded", { exact: true })).toHaveCount(0);
  await expect(rows.getByText("Failed", { exact: true })).toHaveCount(1);
});

test("starts a new execution with the same input", async ({ page }) => {
  await page.goto(`/stepfunctions/statemachines/${flow}`);
  await startExecution(page, { n: 7 });
  await expect(page).toHaveURL(/\/stepfunctions\/execution\?/);
  await expect(page.getByText('"n": 7').first()).toBeVisible();
  const firstUrl = page.url();

  await page.getByRole("button", { name: "Actions" }).click();
  await page.getByRole("menuitem", { name: "New execution with same input" }).click();
  const dialog = page.getByRole("dialog", { name: "Start execution" });
  await expect(dialog.getByText('"n": 7')).toBeVisible();
  await dialog.getByRole("button", { name: "Start execution" }).click();

  await expect(flash(page)).toContainText("Started execution");
  await expect(dialog).toBeHidden();
  await expect(page).not.toHaveURL(firstUrl);
  await expect(page).toHaveURL(/\/stepfunctions\/execution\?/);
  await expect(page.getByText('"n": 7').first()).toBeVisible();
});

test("an input over 256 KB is refused and nothing starts", async ({ page }) => {
  await page.goto(`/stepfunctions/statemachines/${flow}`);
  await page.getByRole("button", { name: "Start execution" }).first().click();
  const dialog = page.getByRole("dialog");
  await setEditor(page, JSON.stringify({ x: "y".repeat(TOO_LARGE_INPUT_CHARS) }));
  await dialog.getByRole("button", { name: "Start execution" }).click();

  await expect(dialog.getByText("Use at most 256 KB: AWS refuses a bigger input.")).toBeVisible();
  await expect(page).toHaveURL(/\/stepfunctions\/statemachines\//);
});

test("a running execution can be stopped", async ({ page }) => {
  await page.goto(`/stepfunctions/statemachines/${waiter}`);
  await startExecution(page, {});

  await expect(page.getByText("Running", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Stop execution" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Stop execution" }).click();
  await expect(flash(page)).toContainText("Stopped execution");
  await expect(page.getByText("Aborted").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Stop execution" })).toHaveCount(0);
});

test("the state machine can be the target of an EventBridge rule", async ({ page }) => {
  await events.send(
    new PutRuleCommand({ Name: rule, EventPattern: JSON.stringify({ source: ["lc.e2e.sfn"] }) }),
  );
  await page.goto(`/eventbridge/rules/default/${rule}`);
  await page.getByRole("link", { name: "Add target" }).click();
  const form = page.locator("form");
  await choose(page, form, /Type/, { name: "Step Functions" });
  await choose(page, form, /Choose a resource|Step Functions/, { name: flow });
  await form.getByRole("button", { name: "Add target" }).click();
  await expect(flash(page)).toContainText("Added target");

  await page.getByRole("link", { name: flow }).click();
  await expect(page.getByRole("heading", { level: 1, name: flow })).toBeVisible();
});

test("create a state machine, edit its definition, then delete it", async ({ page }) => {
  await page.goto("/stepfunctions/statemachines");
  await page.getByRole("link", { name: "Create state machine" }).first().click();
  const form = page.locator("form");
  await form.getByRole("textbox", { name: "Name" }).fill(created);
  await form.getByRole("button", { name: "Create state machine" }).click();
  await expect(flash(page)).toContainText(`Created state machine ${created}`);
  await startExecution(page, {});
  await expect(page.getByText("Succeeded").first()).toBeVisible();

  await page.goto(`/stepfunctions/statemachines/${created}`);
  await page.getByRole("link", { name: "Edit", exact: true }).click();
  await setEditor(page, "{");
  await form.getByRole("button", { name: "Save changes" }).click();
  await expect(form.getByText(/JSON/).first()).toBeVisible();
  await expect(page).toHaveURL(/\/edit$/);

  await setEditor(
    page,
    JSON.stringify({ StartAt: "Edited", States: { Edited: { Type: "Pass", End: true } } }),
  );
  await form.getByRole("button", { name: "Save changes" }).click();
  await expect(flash(page)).toContainText(`Saved state machine ${created}`);
  await page.getByRole("tab", { name: "Definition" }).click();
  await expect(page.getByText('"StartAt": "Edited"')).toBeVisible();

  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await confirmDelete(page.getByRole("dialog"));
  await expect(flash(page)).toContainText(`Deleted state machine ${created}`);
  await expect(page).toHaveURL(/\/statemachines$/);
  await expect(page.getByRole("link", { name: created })).toHaveCount(0);
});
