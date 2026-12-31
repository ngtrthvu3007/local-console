import {
  CreateEmailTemplateCommand,
  DeleteEmailTemplateCommand,
  type EmailTemplateContent,
  GetEmailTemplateCommand,
  paginateListEmailTemplates,
  type SESv2Client,
  TestRenderEmailTemplateCommand,
  UpdateEmailTemplateCommand,
} from "@aws-sdk/client-sesv2";
import { collectPages } from "#shared/aws/pagination.ts";
import { runEach } from "#shared/utils/bulk.ts";
import { parseMime } from "../mailbox.ts";

export const listTemplates = (ses: SESv2Client) =>
  collectPages(paginateListEmailTemplates({ client: ses }, {}), (page) => page.TemplatesMetadata);

export const getTemplate = async (ses: SESv2Client, name: string) =>
  (await ses.send(new GetEmailTemplateCommand({ TemplateName: name }))).TemplateContent ?? {};

export const createTemplate = (ses: SESv2Client, name: string, content: EmailTemplateContent) =>
  ses.send(new CreateEmailTemplateCommand({ TemplateName: name, TemplateContent: content }));

export const updateTemplate = (ses: SESv2Client, name: string, content: EmailTemplateContent) =>
  ses.send(new UpdateEmailTemplateCommand({ TemplateName: name, TemplateContent: content }));

export async function renderTemplate(ses: SESv2Client, name: string, data: string) {
  const { RenderedTemplate } = await ses.send(
    new TestRenderEmailTemplateCommand({ TemplateName: name, TemplateData: data }),
  );
  const { subject, html, text } = await parseMime(RenderedTemplate ?? "");
  return { subject, html, text };
}

export const deleteTemplates = (ses: SESv2Client, names: readonly string[]) =>
  runEach(names, String, (name) =>
    ses.send(new DeleteEmailTemplateCommand({ TemplateName: name })),
  );
