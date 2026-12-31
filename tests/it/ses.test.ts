import {
  CreateEmailIdentityCommand,
  CreateEmailTemplateCommand,
  DeleteEmailIdentityCommand,
  DeleteEmailTemplateCommand,
  GetEmailTemplateCommand,
  ListEmailTemplatesCommand,
  SESv2Client,
  SendEmailCommand,
} from "@aws-sdk/client-sesv2";
import { createSesService } from "@localconsole/core/ses";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  AWS_PROXY_URL,
  consoleConfig,
  deleteMail,
  deleteMails,
  mailbox,
  uniqueName,
  viaConsole,
} from "./helpers.ts";

const sender = `${uniqueName("sender")}@example.com`;
const template = uniqueName("template");
const editedTemplate = uniqueName("template");
let region: string;
let ses: SESv2Client;

const send = (subject: string) =>
  ses.send(
    new SendEmailCommand({
      FromEmailAddress: sender,
      Destination: {
        ToAddresses: ["to@example.com"],
        CcAddresses: ["cc@example.com"],
        BccAddresses: ["bcc@example.com"],
      },
      Content: {
        Simple: {
          Subject: { Data: subject },
          Body: { Text: { Data: "hello" } },
          Headers: [{ Name: "X-Lc-Test", Value: "1" }],
        },
      },
    }),
  );

beforeAll(async () => {
  region = (await consoleConfig()).region;
  ses = new SESv2Client(viaConsole(region));
});

afterAll(async () => {
  await deleteMails((mail) => mail.Source === sender);
  await ses.send(new DeleteEmailIdentityCommand({ EmailIdentity: sender })).catch(() => undefined);
  for (const name of [template, editedTemplate])
    await ses.send(new DeleteEmailTemplateCommand({ TemplateName: name })).catch(() => undefined);
});

describe("SES through /aws", () => {
  it("rejects mail from an address that is not verified", async () => {
    await expect(send("rejected")).rejects.toMatchObject({ name: "MessageRejected" });
  });

  it("keeps a sent mail in the mailbox of its region", async () => {
    await ses.send(new CreateEmailIdentityCommand({ EmailIdentity: sender }));
    const subject = uniqueName("mail");
    await send(subject);
    const mail = (await mailbox()).find(
      (item) => item.Source === sender && item.Subject === subject,
    );
    expect(mail).toMatchObject({
      Region: region,
      Subject: subject,
      Destination: {
        ToAddresses: ["to@example.com"],
        CcAddresses: ["cc@example.com"],
        BccAddresses: ["bcc@example.com"],
      },
      Headers: [{ Name: "X-Lc-Test", Value: "1" }],
    });
  });

  it("deletes only the mail with the given id", async () => {
    await send("first");
    await send("second");
    const mails = (await mailbox()).filter((item) => item.Source === sender);
    const first = mails.find((item) => item.Subject === "first");
    const second = mails.find((item) => item.Subject === "second");
    expect(first && second).toBeTruthy();
    if (first) await deleteMail(first.Id);
    const left = (await mailbox()).map((item) => item.Id);
    expect(left).not.toContain(first?.Id);
    expect(left).toContain(second?.Id);
  });

  it("reads, renders, sends and deletes a template", async () => {
    await ses.send(
      new CreateEmailTemplateCommand({
        TemplateName: template,
        TemplateContent: { Subject: "Hi {{name}}", Text: "Dear {{name}}" },
      }),
    );
    const names = async () =>
      ((await ses.send(new ListEmailTemplatesCommand({}))).TemplatesMetadata ?? []).map(
        (item) => item.TemplateName,
      );
    expect(await names()).toContain(template);
    const got = await ses.send(new GetEmailTemplateCommand({ TemplateName: template }));
    expect(got.TemplateContent?.Subject).toBe("Hi {{name}}");

    const service = createSesService(ses, { flociUrl: AWS_PROXY_URL, region });
    const rendered = await service.renderTemplate(template, '{"name":"Vũ"}');
    expect(rendered).toMatchObject({ subject: "Hi Vũ", text: expect.stringContaining("Dear Vũ") });
    await expect(service.renderTemplate(template, "{}")).rejects.toThrow(
      "Attribute 'name' is not present in the rendering data.",
    );

    const id = await service.sendEmail({
      from: sender,
      to: "to@example.com",
      content: { template, data: '{"name":"An"}' },
    });
    expect((await mailbox()).find((item) => item.Id === id)?.Subject).toBe("Hi An");

    await ses.send(new DeleteEmailTemplateCommand({ TemplateName: template }));
    expect(await names()).not.toContain(template);
  });

  it("creates and edits a template, and never overwrites one that exists", async () => {
    const service = createSesService(ses, { flociUrl: AWS_PROXY_URL, region });
    const content = { Subject: "Hi {{name}}", Html: "<p>{{name}}</p>", Text: "Dear {{name}}" };
    const data = '{"name":"An"}';

    await service.createTemplate(editedTemplate, content);
    expect((await service.renderTemplate(editedTemplate, data)).subject).toBe("Hi An");
    await expect(
      service.createTemplate(editedTemplate, { Subject: "Other", Text: "Other" }),
    ).rejects.toMatchObject({ name: "AlreadyExistsException" });
    expect(await service.getTemplate(editedTemplate)).toEqual(content);

    await service.updateTemplate(editedTemplate, { ...content, Subject: "Bye {{name}}" });
    const id = await service.sendEmail({
      from: sender,
      to: "to@example.com",
      content: { template: editedTemplate, data },
    });
    expect((await mailbox()).find((item) => item.Id === id)?.Subject).toBe("Bye An");
  });
});
