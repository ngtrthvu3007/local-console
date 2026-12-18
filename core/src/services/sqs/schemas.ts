import { z } from "zod";
import { kmsKeyIdSchema } from "#services/kms/schemas.ts";
import { byteLength, formatBytes } from "#shared/utils/format.ts";
import {
  enumOfKeys,
  fifoNameIssue,
  issueAdder,
  wholeNumberIn,
} from "#shared/validation/schemas.ts";
import { attributeIssues, attributeSchema } from "#services/sns/schemas.ts";
import { MAX_MESSAGE_ATTRIBUTES } from "#services/sns/constants.ts";
import { SQS_BATCH_SIZE } from "#services/lambda/constants.ts";
import { mappingOptionsIssues, mappingOptionsShape } from "#services/lambda/schemas.ts";
import { DEFAULT_MAPPING_OPTIONS } from "#services/lambda/mappingOptions.ts";
import {
  QUEUE_ENCRYPTION,
  MAX_RECEIVE_COUNT,
  QUEUE_NAME_MAX_LENGTH,
  QUEUE_TYPES,
  SETTING_LIMITS,
} from "./constants.ts";

export const createQueueSchema = z
  .object({
    type: enumOfKeys(QUEUE_TYPES),
    name: z.string().trim(),
    contentBasedDedup: z.boolean(),
    encryption: z.enum([QUEUE_ENCRYPTION.sseSqs, QUEUE_ENCRYPTION.sseKms]),
    kmsKeyId: kmsKeyIdSchema,
  })
  .superRefine(({ type, name }, context) => {
    const issue = fifoNameIssue("queue", name, type === "fifo", QUEUE_NAME_MAX_LENGTH);
    if (issue) issueAdder(context)("name", issue);
  });

export type CreateQueueForm = z.input<typeof createQueueSchema>;

// Form initial values; MCP uses them as defaults for fields the agent omits
export const CREATE_QUEUE_DEFAULTS = {
  type: "standard",
  contentBasedDedup: false,
  encryption: QUEUE_ENCRYPTION.sseSqs,
  kmsKeyId: "",
} satisfies Omit<CreateQueueForm, "name">;

export const queueSettingsSchema = z.object({
  visibilityTimeout: wholeNumberIn(SETTING_LIMITS.visibilityTimeout, "seconds"),
  delay: wholeNumberIn(SETTING_LIMITS.delay, "seconds"),
  retention: wholeNumberIn(SETTING_LIMITS.retention, "seconds"),
  maxMessageSizeKiB: wholeNumberIn(SETTING_LIMITS.maxMessageSizeKiB, "KiB"),
  receiveWait: wholeNumberIn(SETTING_LIMITS.receiveWait, "seconds"),
  contentBasedDedup: z.boolean(),
});

export const deadLetterSchema = z
  .object({
    enabled: z.boolean(),
    deadLetterTargetArn: z.string(),
    maxReceiveCount: z.string().trim(),
  })
  .superRefine((values, context) => {
    if (!values.enabled) return;

    const addIssue = issueAdder(context);
    if (!values.deadLetterTargetArn) addIssue("deadLetterTargetArn", "Choose a queue.");
    const count = wholeNumberIn(MAX_RECEIVE_COUNT, "receives").safeParse(values.maxReceiveCount);
    if (!count.success) addIssue("maxReceiveCount", count.error.issues[0].message);
  });

interface SendTarget {
  fifo: boolean;
  contentBasedDedup: boolean;
  maxMessageSize: number; // byte
}

export const sendMessageSchema = ({ fifo, contentBasedDedup, maxMessageSize }: SendTarget) =>
  z
    .object({
      body: z.string(),
      groupId: z.string().trim(),
      dedupId: z.string().trim(),
      delaySeconds: wholeNumberIn(SETTING_LIMITS.delay, "seconds").optional(),
      attributes: z.array(attributeSchema).max(MAX_MESSAGE_ATTRIBUTES).optional(),
    })
    .superRefine((values, context) => {
      const addIssue = issueAdder(context);
      attributeIssues(values.attributes ?? [], addIssue);

      if (!values.body) addIssue("body", "Enter a message body.");
      else if (byteLength(values.body) > maxMessageSize)
        addIssue("body", `The body must be at most ${formatBytes(maxMessageSize)}.`);

      if (!fifo) return;
      // Check before sending; SQS would return MissingParameter
      if (!values.groupId) addIssue("groupId", "Enter a message group ID.");
      if (!contentBasedDedup && !values.dedupId)
        addIssue("dedupId", "Enter a deduplication ID, or turn on content-based deduplication.");
    });

export const queueTriggerSchema = z
  .object({
    functionName: z
      .string()
      .min(1, "Choose a function.")
      .describe("Name of the Lambda function to run."),
    batchSize: wholeNumberIn(SQS_BATCH_SIZE, "messages"),
    enabled: z.boolean(),
    ...mappingOptionsShape,
  })
  .superRefine((values, context) => mappingOptionsIssues("sqs", values, issueAdder(context)));

export const QUEUE_TRIGGER_DEFAULTS = {
  batchSize: String(SQS_BATCH_SIZE.default),
  enabled: true,
  ...DEFAULT_MAPPING_OPTIONS,
} satisfies Omit<z.input<typeof queueTriggerSchema>, "functionName">;
