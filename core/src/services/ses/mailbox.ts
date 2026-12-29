import { z } from "zod";
import { sentAt } from "#shared/floci/inbox.ts";
import { base64ToUtf8 } from "#shared/utils/encoding.ts";
import { containsText } from "#shared/utils/format.ts";
import { ADDRESS_SEPARATOR, UNNAMED_ATTACHMENT } from "./constants.ts";

export { sentAt };

// SendRawEmail mail only has RawData and blocked mail only RejectReason, so any other field may be missing
const addressListSchema = z.array(z.string()).nullish();

const emailSchema = z.object({
  Id: z.string(),
  Region: z.string(),
  Timestamp: z.string(),
  Source: z.string().nullish(),
  ReturnPath: z.string().nullish(),
  Subject: z.string().nullish(),
  RawData: z.string().nullish(),
  RejectReason: z.string().nullish(),
  Destination: z
    .object({
      ToAddresses: addressListSchema,
      CcAddresses: addressListSchema,
      BccAddresses: addressListSchema,
    })
    .nullish(),
  ReplyToAddresses: addressListSchema,
  Body: z.object({ text_part: z.string().nullish(), html_part: z.string().nullish() }).nullish(),
  Attachments: z
    .array(
      z.object({
        FileName: z.string(),
        ContentType: z.string().nullish(),
        Size: z.number().nullish(),
      }),
    )
    .nullish(),
  Headers: z.array(z.object({ Name: z.string(), Value: z.string() })).nullish(),
});

export type Email = z.infer<typeof emailSchema>;

export const mailboxSchema = z.object({ messages: z.array(emailSchema) });

export function recipientsOf(email: Email): string[] {
  const destination = email.Destination;

  return [destination?.ToAddresses, destination?.CcAddresses, destination?.BccAddresses].flatMap(
    (addresses) => addresses ?? [],
  );
}

export function matchesSearch(email: Email, search: string): boolean {
  // An empty search must keep mail without searchable fields (blocked mail only has RejectReason)
  if (!search) return true;
  return containsText([...recipientsOf(email), email.Source, email.Subject], search);
}

export interface HeaderLine {
  name: string;
  value: string;
}

const joinAddresses = (addresses: string[] | null | undefined) =>
  addresses?.join(ADDRESS_SEPARATOR);

// Mail without RawData has no original headers: rebuild them from the fields Floci already parsed
export function headersFromFields(email: Email): HeaderLine[] {
  const lines = [
    { name: "From", value: email.Source },
    { name: "Return-Path", value: email.ReturnPath },
    { name: "To", value: joinAddresses(email.Destination?.ToAddresses) },
    { name: "Cc", value: joinAddresses(email.Destination?.CcAddresses) },
    { name: "Bcc", value: joinAddresses(email.Destination?.BccAddresses) },
    { name: "Reply-To", value: joinAddresses(email.ReplyToAddresses) },
    { name: "Subject", value: email.Subject },
    { name: "Date", value: new Date(sentAt(email)).toUTCString() },
    ...(email.Headers ?? []).map(({ Name, Value }) => ({ name: Name, value: Value })),
  ];

  return lines.filter((line): line is HeaderLine => Boolean(line.value));
}

interface EmailAttachment {
  fileName: string;
  mimeType: string;
  content: ArrayBuffer | Uint8Array<ArrayBuffer>;
}

interface EmailContent {
  subject?: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  html?: string;
  text?: string;
  headers: HeaderLine[];
  attachments: EmailAttachment[];
}

export async function readEmail(email: Email): Promise<EmailContent> {
  if (!email.RawData) return contentFromFields(email);

  try {
    return await contentFromMime(email.RawData, email.Destination);
  } catch {
    // Broken RawData (bad base64, bad MIME): still show the fields Floci parsed
    return contentFromFields(email);
  }
}

// Load postal-mime only when there is MIME to read
export async function parseMime(mime: string | Uint8Array) {
  const { default: PostalMime } = await import("postal-mime");
  return PostalMime.parse(mime);
}

async function contentFromMime(
  rawData: string,
  destination: Email["Destination"],
): Promise<EmailContent> {
  const mime = await parseMime(Uint8Array.fromBase64(rawData));

  const addressesOf = (field: "to" | "cc" | "bcc") =>
    (mime[field] ?? [])
      .flatMap((address) => address.group ?? address)
      .map(({ address }) => address);
  const bcc = addressesOf("bcc");

  return {
    subject: mime.subject,
    to: addressesOf("to"),
    cc: addressesOf("cc"),
    bcc: bcc.length ? bcc : (destination?.BccAddresses ?? []),
    html: mime.html,
    text: mime.text,
    headers: mime.headers.map(({ key, value }) => ({ name: key, value })),
    attachments: mime.attachments.map((attachment) => ({
      fileName: attachment.filename ?? UNNAMED_ATTACHMENT,
      mimeType: attachment.mimeType,
      // attachmentEncoding defaults to ArrayBuffer, but calendars (.ics) come as Uint8Array. The
      // type also allows string, which postal-mime never returns
      content: attachment.content as EmailAttachment["content"],
    })),
  };
}

const contentFromFields = (email: Email): EmailContent => ({
  subject: email.Subject ?? undefined,
  to: email.Destination?.ToAddresses ?? [],
  cc: email.Destination?.CcAddresses ?? [],
  bcc: email.Destination?.BccAddresses ?? [],
  html: email.Body?.html_part ?? undefined,
  text: email.Body?.text_part ?? undefined,
  headers: headersFromFields(email),
  attachments: [],
});

// SendRawEmail mail has no Subject / Destination: parse the MIME to show them in the list
export function needsMimeFields(email: Email): boolean {
  return Boolean(email.RawData) && !email.RejectReason && (!email.Subject || !email.Destination);
}

export function withMimeFields(
  email: Email,
  { subject, to, cc = [], bcc = [] }: Pick<EmailContent, "subject" | "to" | "cc" | "bcc">,
): Email {
  const hasRecipients = to.length + cc.length + bcc.length > 0;

  return {
    ...email,
    Subject: email.Subject || subject,
    Destination:
      email.Destination ??
      (hasRecipients ? { ToAddresses: to, CcAddresses: cc, BccAddresses: bcc } : email.Destination),
  };
}

export function rawText(rawData: string): string {
  try {
    return base64ToUtf8(rawData);
  } catch {
    // Bad base64: the Raw tab still shows the original string
    return rawData;
  }
}
