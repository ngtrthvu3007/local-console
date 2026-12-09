import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";
import { consoleConfig, deleteMails, viaConsole } from "../it/helpers.ts";
import { expect, test, uniqueName } from "./fixtures.ts";

const sender = `${uniqueName("sender")}@example.com`;
const subject = uniqueName("mail");

const SANDBOX_BLOCKED_LOG = "Blocked script execution";

// Chrome logs console.error each time the sandbox blocks a script: not a page error
const dropSandboxNoise = (errors: string[]) =>
  errors.splice(0, errors.length, ...errors.filter((line) => !line.includes(SANDBOX_BLOCKED_LOG)));

test.describe.configure({ mode: "serial" });

test("add a sender identity", async ({ page }) => {
  await page.goto("/ses/identities");
  await page.getByRole("button", { name: "Add email" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Email address" }).fill(sender);
  await dialog.getByRole("button", { name: "Add email" }).click();
  await expect(page.getByRole("row", { name: new RegExp(sender) })).toContainText("Verified");
});

test("open a sent mail: scripts stay off, links open a new tab", async ({
  page,
  baseURL,
  context,
  pageErrors,
}) => {
  const ses = new SESv2Client(viaConsole((await consoleConfig()).region));
  await ses.send(
    new SendEmailCommand({
      FromEmailAddress: sender,
      Destination: { ToAddresses: ["to@example.com"] },
      Content: {
        Simple: {
          Subject: { Data: subject },
          Body: {
            Html: {
              Data: `<a href="${baseURL}/ses/identities">Confirm account</a><script>document.body.dataset.ran = "yes"</script>`,
            },
          },
        },
      },
    }),
  );
  await page.goto("/ses/mailbox");
  await page
    .getByRole("row", { name: new RegExp(subject) })
    .getByRole("link")
    .click();
  const frame = page.frameLocator('iframe[title="Email HTML"]');
  const link = frame.getByRole("link", { name: "Confirm account" });
  await expect(link).toBeVisible();
  await expect(frame.locator("body")).not.toHaveAttribute("data-ran", /.*/);
  const [popup] = await Promise.all([context.waitForEvent("page"), link.click()]);
  await expect(popup).toHaveURL(/\/ses\/identities$/);
  await popup.close();
  dropSandboxNoise(pageErrors);
});

test("pages the mailbox and remembers the page size and search", async ({ page }) => {
  const MAIL_COUNT = 60;
  const batch = uniqueName("batch");
  const ses = new SESv2Client(viaConsole((await consoleConfig()).region));

  try {
    for (let index = 0; index < MAIL_COUNT; index++)
      await ses.send(
        new SendEmailCommand({
          FromEmailAddress: sender,
          Destination: { ToAddresses: ["to@example.com"] },
          Content: {
            Simple: { Subject: { Data: `${batch} ${index}` }, Body: { Text: { Data: "hi" } } },
          },
        }),
      );

    await page.goto(`/ses/mailbox?search=${batch}`);
    const search = page.getByRole("searchbox", { name: "Find by recipient, sender or subject" });
    await expect(page.getByText(`${MAIL_COUNT} matches`).first()).toBeVisible();
    const nextPage = page.getByRole("button", { name: "Next page" });
    await expect(nextPage).toBeEnabled();

    await page.getByRole("button", { name: "Preferences" }).click();
    const preferences = page.getByRole("dialog", { name: "Preferences" });
    await preferences.getByText("100 items").click();
    await preferences.getByRole("button", { name: "Confirm" }).click();
    await expect(nextPage).toBeDisabled();

    await page.reload();
    await expect(search).toHaveValue(batch);
    await expect(page.getByText(`${MAIL_COUNT} matches`).first()).toBeVisible();
    await expect(nextPage).toBeDisabled();
  } finally {
    await deleteMails((mail) => Boolean(mail.Subject?.startsWith(batch)));
  }
});

test("delete the mail and the identity", async ({ page, pageErrors }) => {
  await page.goto("/ses/mailbox");
  await page
    .getByRole("row", { name: new RegExp(subject) })
    .getByRole("link")
    .click();
  await page.getByRole("button", { name: "Delete", exact: true }).last().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox").fill("delete");
  await dialog.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("row", { name: new RegExp(subject) })).toHaveCount(0);
  dropSandboxNoise(pageErrors);

  await page.goto("/ses/identities");
  await page
    .getByRole("row", { name: new RegExp(sender) })
    .getByRole("checkbox")
    .click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  const identityDialog = page.getByRole("dialog");
  await identityDialog.getByRole("textbox").fill("delete");
  await identityDialog.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("row", { name: new RegExp(sender) })).toHaveCount(0);
});
