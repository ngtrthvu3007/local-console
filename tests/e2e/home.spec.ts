import { DeleteParameterCommand, PutParameterCommand, SSMClient } from "@aws-sdk/client-ssm";
import { BASE_FLOCI_VERSION, TESTED_FLOCI_VERSION } from "@localconsole/core/shared";
import { consoleConfig, viaConsole } from "../it/helpers.ts";
import { expect, test, uniqueName } from "./fixtures.ts";

const CONTINUE_LIST = "Continue where you left off";

test("the side navigation stays closed after a reload", async ({ page }) => {
  await page.goto("/");
  const navigationLink = page
    .getByRole("navigation", { name: "Side navigation" })
    .getByRole("link", { name: "S3", exact: true });

  await expect(navigationLink).toBeVisible();
  await page.getByRole("button", { name: "Close side navigation" }).click();
  await expect(navigationLink).toBeHidden();
  await page.reload();
  await expect(page.getByRole("button", { name: "Open side navigation" })).toBeVisible();
  await expect(navigationLink).toBeHidden();

  await page.getByRole("button", { name: "Open side navigation" }).click();
  await page.reload();
  await expect(navigationLink).toBeVisible();
});

test("search opens a service by name, '/' focuses it", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Console Home" })).toBeVisible();
  await expect(page).toHaveTitle("Local Console");
  await page.keyboard.press("/");
  const search = page.getByRole("combobox", { name: "Search services and resources" });
  await expect(search).toBeFocused();
  await search.fill("queue service");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/$/);
  await search.fill("sqs");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: /^Queues/ })).toBeVisible();
  await expect(page).toHaveTitle("Queues · Amazon SQS · Local Console");
  await expect(search).toHaveValue("");
  await expect(search).not.toBeFocused();

  await search.fill("lambda");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: /^Functions/ })).toBeVisible();
});

test("the region menu explains where the region comes from", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /^Region: / }).click();
  await expect(page.getByRole("menuitem", { name: /Only this browser switches/ })).toHaveAttribute(
    "href",
    "https://ngtrthvu3007.github.io/local-console/guide/troubleshooting#lists-are-empty-but-my-app-created-resources",
  );
});

test("a skip link jumps past the navigation", async ({ page }) => {
  await page.goto("/sqs/queues");
  await expect(page.getByRole("heading", { level: 1, name: /^Queues/ })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#main-content")).toBeFocused();
  await expect(page).toHaveURL(/\/sqs\/queues$/);
});

test("'/' typed in a page field stays in the field", async ({ page }) => {
  await page.goto("/sqs/queues");
  const filter = page.getByRole("searchbox").first();
  // Type key by key (fill doesn't fire keydown) so the shortcut gets a chance to steal focus
  await filter.pressSequentially("a/b");
  await expect(filter).toHaveValue("a/b");
  await expect(filter).toBeFocused();
});

test("an unknown page keeps the console layout", async ({ page }) => {
  await page.goto("/s3/does-not-exist/at-all");
  await expect(page.getByRole("navigation", { name: "Side navigation" })).toBeVisible();
  await expect(page.getByText("Unexpected Application Error!")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
  await page.getByRole("link", { name: "Back to Console Home" }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("a page asks to start Floci while it is down, and comes back once it answers", async ({
  page,
}) => {
  // Fake Floci being down via /api/health; other requests still reach the real Floci, so there are
  // no network errors
  await page.route("**/api/health", (route) =>
    route.fulfill({
      json: {
        status: "unavailable",
        endpoint: "http://localhost.floci.io:4566",
        error: "down",
      },
    }),
  );
  await page.goto("/sqs/queues");
  await expect(page.getByRole("heading", { level: 1, name: "Floci isn't running" })).toBeVisible();
  await expect(page.getByText("docker compose up -d floci", { exact: true })).toBeVisible();

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Console Home" })).toBeVisible();

  await page.goto("/sqs/queues");
  // Pages load lazily: wait for the console to poll /api/health (still faked) before letting
  // Floci come "back up"
  await expect(page.getByRole("heading", { level: 1, name: "Floci isn't running" })).toBeVisible();
  await page.unroute("**/api/health");
  await page.getByRole("button", { name: "Check again" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /^Queues/ })).toBeVisible();
});

test.describe(() => {
  test.use({ flociOutage: true });

  test("a list that failed as Floci went down reloads by itself once Floci answers", async ({
    page,
  }) => {
    const toFloci = (url: URL) => url.pathname.startsWith("/aws/");
    await page.route(toFloci, (route) => route.fulfill({ status: 504, body: "" }));
    await page.goto("/sqs/queues");
    await expect(page.getByText("Floci didn't answer (HTTP 504)")).toBeVisible();

    await page.route("**/api/health", (route) =>
      route.fulfill({
        json: {
          status: "unavailable",
          endpoint: "http://localhost.floci.io:4566",
          error: "down",
        },
      }),
    );
    await expect(
      page.getByRole("heading", { level: 1, name: "Floci isn't running" }),
    ).toBeVisible();

    await page.unroute(toFloci);
    await page.unroute("**/api/health");
    await expect(page.getByRole("heading", { level: 1, name: /^Queues/ })).toBeVisible();
    await expect(page.getByText("Floci didn't answer")).toHaveCount(0);
  });
});

test.describe(() => {
  test.use({ danglingProbes: true });

  test("continue goes back to a page named in the query, and forgets it once deleted", async ({
    page,
  }) => {
    const ssm = new SSMClient(viaConsole((await consoleConfig()).region));
    const name = `/${uniqueName("continue")}/db-host`;
    await ssm.send(new PutParameterCommand({ Name: name, Value: "x", Type: "String" }));
    const recent = page.getByRole("list", { name: CONTINUE_LIST });
    const row = recent.getByRole("link", { name, exact: true });

    try {
      await page.goto(`/ssm/parameters/detail?${new URLSearchParams({ name })}`);
      await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
      await page.getByRole("tab", { name: "History" }).click();
      await page.goto("/");
      await expect(row).toHaveCount(1);

      await row.click();
      await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
      await expect(page.getByRole("tab", { name: "Details" })).toHaveAttribute(
        "aria-selected",
        "true",
      );
    } finally {
      await ssm.send(new DeleteParameterCommand({ Name: name }));
    }

    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: /not found/i })).toBeVisible();
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "Console Home" })).toBeVisible();
    await expect(row).toHaveCount(0);
  });
});

test("reset asks to type 'reset', then calls Floci's reset", async ({ page }) => {
  // Fake the reset: tests must never wipe real Floci data
  const resets: string[] = [];
  await page.route("**/aws/_floci/state/reset", (route) => {
    resets.push(route.request().method());
    return route.fulfill({ json: { status: "OK" } });
  });
  await page.goto("/sqs/queues");
  await expect(page.getByRole("heading", { level: 1, name: /^Queues/ })).toBeVisible();
  await page.goto("/");
  const recent = page.getByRole("list", { name: CONTINUE_LIST });
  await expect(recent.getByRole("link", { name: "Queues", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Reset data" }).click();
  const dialog = page.getByRole("dialog", { name: "Reset all Floci data?" });
  await expect(dialog.getByText("docker compose restart floci")).toBeVisible();
  const confirm = dialog.getByRole("button", { name: "Reset", exact: true });
  await expect(confirm).toBeDisabled();
  await dialog.getByRole("textbox").fill("reset");
  await confirm.click();
  await expect(page.getByText("Reset Floci: all data deleted")).toBeVisible();
  await expect(dialog).toBeHidden();
  expect(resets).toEqual(["POST"]);
  await expect(recent).toHaveCount(0);

  await page.getByRole("button", { name: "Reset data" }).click();
  await expect(dialog.getByRole("textbox")).toHaveValue("");
  await expect(confirm).toBeDisabled();
});

test("the reset dialog warns about RDS and cache containers only before Floci 2.7.0", async ({
  page,
}) => {
  const databaseNote = page.getByText(/^Floci keeps database containers running after a reset/);
  const openDialog = async () => {
    await page.goto("/");
    await page.getByRole("button", { name: "Reset data" }).click();
    await expect(page.getByRole("dialog", { name: "Reset all Floci data?" })).toBeVisible();
  };

  const flociVersion = (version: string) =>
    page.route("**/aws/_floci/info", (route) =>
      route.fulfill({ json: { version, edition: "community" } }),
    );

  await flociVersion(BASE_FLOCI_VERSION);
  await openDialog();
  await expect(databaseNote).toBeVisible();
  await expect(page.getByText(/^Floci keeps cache containers running after a reset/)).toBeVisible();

  await page.unroute("**/aws/_floci/info");
  await flociVersion(TESTED_FLOCI_VERSION);
  await openDialog();
  await expect(
    page.getByText(/DocumentDB clusters and Amazon MQ brokers keep running/),
  ).toBeVisible();
  await expect(databaseNote).toHaveCount(0);
});

test("home shows how to connect an AI agent to the MCP server of this console", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Connect your AI agent" })).toBeVisible();
  // This tab name only exists on this card
  const card = page.getByRole("main");
  const origin = new URL(page.url()).origin;
  for (const tab of ["Claude Code", "Codex", "Cursor and others"]) {
    await expect(card.getByRole("tab", { name: tab })).toBeVisible();
  }
  await expect(
    card.getByText(`claude mcp add --transport http local-console ${origin}/mcp`),
  ).toBeVisible();
  await card.getByRole("tab", { name: "Codex" }).click();
  await expect(card.getByText(`url = "${origin}/mcp"`)).toBeVisible();
});

test("shows a Terraform tab with a copyable snippet", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  // The open animation used to push the "Copied" popover off screen; the suite turns motion off
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const card = page.getByRole("main");
  await card.getByRole("tab", { name: "Terraform / OpenTofu" }).click();
  await expect(card.getByText('provider "aws"')).toBeVisible();
  await card.getByRole("button", { name: "Copy Terraform snippet" }).click();
  await expect(page.getByText("Copied")).toBeInViewport();
  const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
  expect(await clipboard()).toContain('provider "aws"');
  await card
    .getByRole("tabpanel", { name: "Terraform / OpenTofu" })
    .getByRole("button", { name: "Copy command" })
    .click();
  await expect.poll(clipboard).toContain("terraform apply");
});

test("warns when Floci is older than the console supports", async ({ page }) => {
  const warning = page.getByText(/This console needs Floci 2\.6\.0 or newer/);
  const fakeVersion = (version: string) =>
    page.route("**/aws/_floci/info", (route) =>
      route.fulfill({ json: { version, edition: "community" } }),
    );

  await fakeVersion("2.4.0");
  await page.goto("/");
  await expect(warning).toContainText("(you run 2.4.0)");
  await expect(warning).toContainText("ghcr.io/ngtrthvu3007/local-console:1.0");

  await page.unroute("**/aws/_floci/info");
  await fakeVersion("2.6.0");
  await page.reload();
  await expect(page.getByText("Floci 2.6.0 at")).toBeVisible();
  await expect(warning).toHaveCount(0);
});
