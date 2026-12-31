import type { EmailTemplateContent } from "@aws-sdk/client-sesv2";
import type { TemplateForm } from "./schemas.ts";

export const toTemplateContent = ({ subject, html, text }: TemplateForm): EmailTemplateContent => ({
  Subject: subject,
  ...(html && { Html: html }),
  ...(text && { Text: text }),
});

export const templateFormValues = (
  name: string,
  { Subject = "", Html = "", Text = "" }: EmailTemplateContent,
): TemplateForm => ({ name, subject: Subject, html: Html, text: Text });
