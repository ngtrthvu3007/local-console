import { z } from "zod";

const SNS_NOTIFICATION_TYPE = "Notification";

const envelopeSchema = z.object({
  Type: z.literal(SNS_NOTIFICATION_TYPE),
  TopicArn: z.string(),
  Message: z.string(),
  Subject: z.string().nullish(),
});

export interface SnsEnvelope {
  topicArn: string;
  message: string;
  subject?: string;
}

export function unwrapSnsEnvelope(body: string): SnsEnvelope | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return undefined;
  }

  const envelope = envelopeSchema.safeParse(parsed);
  if (!envelope.success) return undefined;
  const { TopicArn, Message, Subject } = envelope.data;
  return { topicArn: TopicArn, message: Message, ...(Subject ? { subject: Subject } : {}) };
}
