import {
  CreateEmailTemplateCommand,
  DeleteEmailTemplateCommand,
  SESv2Client,
  SendEmailCommand,
} from "@aws-sdk/client-sesv2";
import { consoleConfig, deleteMails, viaConsole } from "../it/helpers.ts";
import {
  closePanel,
  confirmDelete,
  expect,
  flash,
  setEditor,
  test,
  uniqueName,
} from "./fixtures.ts";

const sender = `${uniqueName("sender")}@example.com`;
const subject = uniqueName("mail");

// Shorter than the page, so it scrolls
const SHORT_VIEWPORT = { width: 1440, height: 500 };
const PHONE_VIEWPORT = { width: 390, height: 500 };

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

test("test a template, then send it with the same data", async ({ page, pageErrors }) => {
  const template = uniqueName("template");
  const ses = new SESv2Client(viaConsole((await consoleConfig()).region));

  try {
    await ses.send(
      new CreateEmailTemplateCommand({
        TemplateName: template,
        TemplateContent: { Subject: `${template} {{name}}`, Html: "<h1>Chào {{name}}</h1>" },
      }),
    );
    await page.goto("/ses/templates");
    await page
      .getByRole("row", { name: new RegExp(template) })
      .getByRole("checkbox")
      .click();
    await page.getByRole("button", { name: "Test template" }).click();

    const testing = page.getByRole("main");
    await setEditor(page, '{"name":"Vũ"}');
    await testing.getByRole("button", { name: "Render" }).click();
    await expect(testing.getByText(`${template} Vũ`)).toBeVisible();
    await expect(
      page.frameLocator('iframe[title="Template HTML"]').getByRole("heading", { name: "Chào Vũ" }),
    ).toBeVisible();

    await setEditor(page, '{"name":"An"}');
    await expect(testing.getByText(`${template} Vũ`)).toHaveCount(0);
    await testing.getByRole("button", { name: "Send with this data" }).click();

    const sending = page.getByRole("dialog", { name: "Send test email" });
    await sending.getByRole("combobox", { name: "From" }).fill(sender);
    await sending.getByRole("button", { name: "Send", exact: true }).click();
    const openInMailbox = page.getByRole("link", { name: "Open in Mailbox" });
    for (const viewport of [PHONE_VIEWPORT, SHORT_VIEWPORT]) {
      await page.setViewportSize(viewport);
      await page
        .locator("#main-content")
        .evaluate((content) => content.scrollIntoView({ block: "end" }));
      await expect(openInMailbox).toBeInViewport({ ratio: 1 });
      await openInMailbox.click({ trial: true });
    }
    await openInMailbox.click();
    await expect(page.getByRole("heading", { name: `${template} An` })).toBeVisible();
    dropSandboxNoise(pageErrors);
  } finally {
    await deleteMails((mail) => Boolean(mail.Subject?.startsWith(template)));
    await ses.send(new DeleteEmailTemplateCommand({ TemplateName: template }));
  }
});

test("send a test email from an identity, then open it in the mailbox", async ({ page }) => {
  const sent = uniqueName("sent");

  try {
    await page.goto("/ses/identities");
    await page
      .getByRole("row", { name: new RegExp(sender) })
      .getByRole("checkbox")
      .click();
    await page.getByRole("button", { name: "Send test email" }).click();
    const dialog = page.getByRole("dialog", { name: "Send test email" });
    await expect(dialog.getByRole("combobox", { name: "From" })).toHaveValue(sender);
    await dialog.getByRole("radio", { name: "Custom recipient" }).check();
    await dialog.getByRole("textbox", { name: "To", exact: true }).fill("to@example.com");
    await dialog.getByRole("textbox", { name: "Subject" }).fill(sent);
    await dialog.getByRole("button", { name: "Send", exact: true }).click();

    await expect(flash(page)).toContainText("Sent a test email to to@example.com");
    await page.getByRole("link", { name: "Open in Mailbox" }).click();
    await expect(page.getByRole("heading", { name: sent })).toBeVisible();
  } finally {
    await deleteMails((mail) => mail.Subject === sent);
  }
});

test("create, edit and delete a template", async ({ page, pageErrors }) => {
  const template = uniqueName("template");
  const heading = page.frameLocator('iframe[title="Template HTML"]').getByRole("heading");
  const row = page.getByRole("row", { name: new RegExp(template) });

  await page.goto("/ses/templates");
  await page.getByRole("link", { name: "Create template" }).first().click();
  const form = page.locator("form");
  await form.getByRole("textbox", { name: "Name" }).fill(template);
  await form.getByRole("textbox", { name: "Subject" }).fill("Order {{orderId}}");
  await setEditor(page, "<h1>Thanks {{name}}</h1>");
  await form.getByRole("button", { name: "Create template" }).click();
  await expect(flash(page)).toContainText(`Created template ${template}`);
  await expect(heading).toHaveText("Thanks {{name}}");

  await closePanel(page);
  await row.getByRole("checkbox").click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(form.getByRole("textbox", { name: "Subject" })).toHaveValue("Order {{orderId}}");
  const syntaxWarning = page.getByText("Floci only fills in simple variables");
  await expect(syntaxWarning).toBeHidden();
  await setEditor(page, "<h1>Hi {{#if name}}{{name}}{{/if}}</h1>");
  await expect(syntaxWarning).toBeVisible();

  await form.getByRole("link", { name: "Cancel" }).click();
  const leaving = page.getByRole("dialog", { name: "Leave this page?" });
  await leaving.getByRole("button", { name: "Cancel" }).click();
  await setEditor(page, "<h1>Hi {{name}}</h1>");
  await form.getByRole("button", { name: "Save changes" }).click();
  await expect(flash(page)).toContainText(`Saved template ${template}`);
  await expect(heading).toHaveText("Hi {{name}}");
  dropSandboxNoise(pageErrors);

  await closePanel(page);
  await row.getByRole("checkbox").click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await confirmDelete(page.getByRole("dialog"));
  await expect(row).toHaveCount(0);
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
