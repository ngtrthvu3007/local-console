import { z } from "zod";
import { E164_PATTERN } from "#shared/constants.ts";
import { kmsKeyIdSchema } from "#services/kms/schemas.ts";
import {
  enumOfKeys,
  fifoNameIssue,
  type AddIssue,
  isDuplicateAt,
  issueAdder,
  numericText,
} from "#shared/validation/schemas.ts";
import {
  ATTRIBUTE_DATA_TYPES,
  DEFAULT_FILTER_SCOPE,
  FILTER_SCOPES,
  HOST_FROM_CONTAINER,
  HTTP_PROTOCOLS,
  MAX_MESSAGE_ATTRIBUTES,
  PHONE_NUMBER_EXAMPLE,
  PROTOCOLS,
  SMS_TYPES,
  TOPIC_NAME_MAX_LENGTH,
  TOPIC_TYPES,
} from "./constants.ts";
import { filterPolicyError } from "./filterPolicy.ts";

export const createTopicSchema = z
  .object({
    type: enumOfKeys(TOPIC_TYPES),
    name: z.string().trim(),
    contentBasedDedup: z.boolean(),
    encrypted: z.boolean(),
    kmsKeyId: kmsKeyIdSchema,
  })
  .superRefine(({ type, name }, context) => {
    const issue = fifoNameIssue("topic", name, type === "fifo", TOPIC_NAME_MAX_LENGTH);
    if (issue) issueAdder(context)("name", issue);
  });

export type CreateTopicForm = z.input<typeof createTopicSchema>;

export const CREATE_TOPIC_DEFAULTS = {
  type: "standard",
  contentBasedDedup: false,
  encrypted: false,
  kmsKeyId: "",
} satisfies Omit<CreateTopicForm, "name">;

export const filterPolicySchema = z
  .object({ filterPolicy: z.string(), filterScope: enumOfKeys(FILTER_SCOPES) })
  .superRefine((values, context) => {
    const error = filterPolicyError(values.filterPolicy);
    if (error) issueAdder(context)("filterPolicy", error);
  });

export const createSubscriptionSchema = z
  .object({
    protocol: enumOfKeys(PROTOCOLS),
    queueArn: z.string().describe("ARN of the SQS queue, for protocol sqs."),
    functionArn: z.string().describe("ARN of the Lambda function, for protocol lambda."),
    url: z
      .string()
      .trim()
      .describe(
        `URL for protocol http or https. For an app on your machine use http://${HOST_FROM_CONTAINER}:<port>/<path>; localhost is Floci itself.`,
      ),
    rawDelivery: z
      .boolean()
      .describe("Send the body as is, without the SNS JSON envelope (sqs, http and https only)."),
    filterPolicy: z
      .string()
      .describe('Filter policy as JSON text, e.g. {"type":["order"]}. Empty = every message.'),
    filterScope: enumOfKeys(FILTER_SCOPES).describe(
      "What the filter policy matches: the message attributes or the message body.",
    ),
  })
  .superRefine((values, context) => {
    const addIssue = issueAdder(context);
    if (values.protocol === "sqs" && !values.queueArn) addIssue("queueArn", "Choose a queue.");
    if (values.protocol === "lambda" && !values.functionArn)
      addIssue("functionArn", "Choose a function.");
    if (HTTP_PROTOCOLS.includes(values.protocol) && !isUrlOf(values.protocol, values.url))
      addIssue("url", `Enter a URL that starts with ${values.protocol}://`);
    const filterError = filterPolicyError(values.filterPolicy);
    if (filterError) addIssue("filterPolicy", filterError);
  });

export const SUBSCRIPTION_DEFAULTS = {
  protocol: "sqs",
  queueArn: "",
  functionArn: "",
  url: "",
  rawDelivery: false,
  filterPolicy: "",
  filterScope: DEFAULT_FILTER_SCOPE,
} satisfies z.input<typeof createSubscriptionSchema>;

function isUrlOf(protocol: string, text: string) {
  try {
    const url = new URL(text);
    return url.protocol === `${protocol}:` && Boolean(url.hostname);
  } catch {
    return false;
  }
}

export const attributeSchema = z.strictObject({
  name: z.string().trim(),
  type: z.enum(ATTRIBUTE_DATA_TYPES).default(ATTRIBUTE_DATA_TYPES[0]),
  value: numericText().describe("Text, or a number for type Number."),
});

export function attributeIssues(
  attributes: z.output<typeof attributeSchema>[],
  addIssue: AddIssue,
) {
  const names = attributes.map((attribute) => attribute.name);

  attributes.forEach((attribute, index) => {
    if (!attribute.name) addIssue(["attributes", index, "name"], "Enter a name.");
    else if (isDuplicateAt(names, index))
      addIssue(["attributes", index, "name"], "Names must be unique.");

    if (!attribute.value) addIssue(["attributes", index, "value"], "Enter a value.");
    else if (attribute.type === "Number" && !Number.isFinite(Number(attribute.value)))
      addIssue(["attributes", index, "value"], "Enter a number.");
  });
}

interface PublishTarget {
  fifo: boolean;
  contentBasedDedup: boolean;
}

export const publishSchema = ({ fifo, contentBasedDedup }: PublishTarget) =>
  z
    .object({
      subject: z.string().trim(),
      body: z.string(),
      attributes: z.array(attributeSchema).max(MAX_MESSAGE_ATTRIBUTES),
      groupId: z.string().trim(),
      dedupId: z.string().trim(),
    })
    .superRefine((values, context) => {
      const addIssue = issueAdder(context);
      if (!values.body.trim()) addIssue("body", "Enter a message body.");
      attributeIssues(values.attributes, addIssue);

      if (!fifo) return;
      // Check before sending; SNS would return InvalidParameter
      if (!values.groupId) addIssue("groupId", "Enter a message group ID.");
      if (!contentBasedDedup && !values.dedupId)
        addIssue("dedupId", "Enter a deduplication ID, or turn on content-based deduplication.");
    });

type PublishForm = z.input<ReturnType<typeof publishSchema>>;

export const PUBLISH_DEFAULTS = {
  subject: "",
  attributes: [],
  groupId: "",
  dedupId: "",
} satisfies Omit<PublishForm, "body">;

export const publishSmsSchema = z.object({
  phoneNumber: z
    .string()
    .trim()
    .regex(E164_PATTERN, `Enter a phone number like ${PHONE_NUMBER_EXAMPLE}.`)
    .describe(`Phone number in E.164 format, e.g. ${PHONE_NUMBER_EXAMPLE}.`),
  message: z.string().trim().min(1, "Enter a message."),
  type: z.enum(SMS_TYPES),
});
