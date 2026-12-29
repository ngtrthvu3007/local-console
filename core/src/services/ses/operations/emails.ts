import { SendEmailCommand, type SESv2Client } from "@aws-sdk/client-sesv2";

type NewEmailContent = { subject: string; body: string } | { template: string; data: string };

export interface NewEmail {
  from: string;
  to: string;
  configurationSet?: string;
  content: NewEmailContent;
}

const contentInput = (content: NewEmailContent) =>
  "template" in content
    ? { Template: { TemplateName: content.template, TemplateData: content.data } }
    : { Simple: { Subject: { Data: content.subject }, Body: { Text: { Data: content.body } } } };

// Returns the message ID, which is the email's ID in the mailbox too
export async function sendEmail(
  ses: SESv2Client,
  { from, to, configurationSet, content }: NewEmail,
) {
  const { MessageId } = await ses.send(
    new SendEmailCommand({
      FromEmailAddress: from,
      Destination: { ToAddresses: [to] },
      ConfigurationSetName: configurationSet,
      Content: contentInput(content),
    }),
  );
  return MessageId;
}
