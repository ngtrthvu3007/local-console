import type { Page } from "@playwright/test";
import {
  CreateStateMachineCommand,
  DeleteStateMachineCommand,
  SFNClient,
  type StateMachineType,
} from "@aws-sdk/client-sfn";
import { isOlderFlociVersion } from "@localconsole/core/shared";
import { ACCOUNT_ID, consoleConfig, flociVersion, viaConsole } from "../it/helpers.ts";
import { expect, flash, setEditor, test, uniqueName } from "./fixtures.ts";

const quick = uniqueName("quick");
const big = uniqueName("big");
const dangling = uniqueName("dangling");
const express = uniqueName("express");
const EXPRESS_NOT_LISTED_FROM = "2.8.0";
const MISSING_FUNCTION = uniqueName("nofn");
// Above the console's COLLAPSE_CHILDREN_LIMIT (20)
const BIG_MAP_ITEMS = Array.from({ length: 25 }, (_, index) => index);

// The last step fails on a missing Lambda, and Floci still probes the function on every page load
test.use({ danglingProbes: true });
test.describe.configure({ mode: "serial" });

let sfn: SFNClient;
let region: string;

const pass = { Type: "Pass", End: true };

test.beforeAll(async () => {
  ({ region } = await consoleConfig());
  sfn = new SFNClient(viaConsole(region));
  const roleArn = `arn:aws:iam::${ACCOUNT_ID}:role/lc-e2e-sfn`;
  const create = (name: string, definition: object, type: StateMachineType = "STANDARD") =>
    sfn.send(
      new CreateStateMachineCommand({
        name,
        roleArn,
        definition: JSON.stringify(definition),
        type,
      }),
    );
  await create(quick, {
    StartAt: "Pause",
    States: { Pause: { Type: "Wait", Seconds: 3, Next: "After" }, After: pass },
  });
  await create(big, {
    StartAt: "Each",
    States: {
      Each: {
        Type: "Map",
        ItemsPath: "$.items",
        Iterator: { StartAt: "Item", States: { Item: pass } },
        End: true,
      },
    },
  });
  await create(dangling, {
    StartAt: "Call",
    States: {
      Call: {
        Type: "Task",
        Resource: `arn:aws:lambda:${region}:${ACCOUNT_ID}:function:${MISSING_FUNCTION}`,
        End: true,
      },
    },
  });
  await create(express, { StartAt: "Only", States: { Only: pass } }, "EXPRESS");
});

test.afterAll(async () => {
  for (const name of [quick, big, dangling, express]) {
    await sfn
      .send(
        new DeleteStateMachineCommand({
          stateMachineArn: `arn:aws:states:${region}:${ACCOUNT_ID}:stateMachine:${name}`,
        }),
      )
      .catch(() => {});
  }
});

async function startWith(page: Page, machine: string, input: object) {
  await page.goto(`/stepfunctions/statemachines/${machine}`);
  await page.getByRole("button", { name: "Start execution" }).first().click();
  await setEditor(page, JSON.stringify(input));
  await page.getByRole("dialog").getByRole("button", { name: "Start execution" }).click();
  await expect(flash(page)).toContainText("Started execution");
}

test("a run that finishes while the page polls ends with every step Succeeded", async ({
  page,
}) => {
  await startWith(page, quick, {});
  await expect(page.getByText("Running", { exact: true }).first()).toBeVisible();
  // Wait 3 s: auto-refresh is running, then the execution finishes between two history polls
  await expect(page.getByText("Succeeded", { exact: true }).first()).toBeVisible({
    timeout: 20_000,
  });
  // The table has collapsible rows: Cloudscape sets role treegrid, so select by tag
  const steps = page.locator("table");
  await expect(steps.getByText("Succeeded", { exact: true })).toHaveCount(2);
  await expect(steps.getByText("Running", { exact: true })).toHaveCount(0);
});

test("a Map with many iterations starts collapsed and expands on demand", async ({ page }) => {
  await startWith(page, big, { items: BIG_MAP_ITEMS });
  await expect(page.getByRole("link", { name: "Each", exact: true })).toBeVisible();
  await expect(page.getByText("Iteration #0")).toBeHidden();

  await page
    .getByRole("button", { name: /expand/i })
    .first()
    .click();
  await expect(page.getByText("Iteration #0")).toBeVisible();
  await expect(page.getByText("Iteration #24")).toBeVisible();
});

test("a task that calls a deleted function is flagged, not linked", async ({ page }) => {
  await startWith(page, dangling, {});
  await expect(page.getByText(`${MISSING_FUNCTION} (not found)`)).toBeVisible();
  await expect(page.getByRole("link", { name: MISSING_FUNCTION })).toHaveCount(0);
});

test("an Express state machine says its executions aren't listed", async ({ page }) => {
  const listed = isOlderFlociVersion(await flociVersion(), EXPRESS_NOT_LISTED_FROM);
  await page.goto(`/stepfunctions/statemachines/${express}`);
  await expect(
    page.getByText(listed ? "No executions" : "Executions not listed", { exact: true }),
  ).toBeVisible();
});
