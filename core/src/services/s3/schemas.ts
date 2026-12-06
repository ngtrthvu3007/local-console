import { z } from "zod";
import type { KeyValue } from "#shared/types/keyValue.ts";
import { kmsKeyIdSchema } from "#services/kms/schemas.ts";
import { enumOfKeys, issueAdder, optionalWholeNumber } from "#shared/validation/schemas.ts";
import {
  AWS_TAG_KEY_PREFIX,
  BUCKET_TAG_LIMIT,
  OBJECT_TAG_LIMIT,
  TAG_KEY_MAX_LENGTH,
  TAG_VALUE_MAX_LENGTH,
  ENCRYPTION_TYPES,
  UPLOAD_ENCRYPTION,
  ADJACENT_DOTS,
  BUCKET_NAME_MAX_LENGTH,
  BUCKET_NAME_MIN_LENGTH,
  BUCKET_NAME_PATTERN,
  FIFO_NOTIFICATION_MESSAGES,
  IP_ADDRESS_PATTERN,
  LIFECYCLE_STATUS,
  MIN_LIFECYCLE_DAYS,
  NOTIFICATION_DESTINATIONS,
  NOTIFICATION_EVENT_TYPES,
  PATH_DELIMITER,
  PRESIGN_METHODS,
  VERSIONING_STATUS,
} from "./constants.ts";
import { FIFO_SUFFIX } from "#services/sqs/constants.ts";
import { asFolderKey } from "./helpers.ts";
import { overlapMessage, overlappingRule, type NotificationRule } from "./notificationRules.ts";

const itemName = z
  .string()
  .trim()
  .min(1, "Enter a name.")
  .refine((name) => !name.includes(PATH_DELIMITER), `Names can't contain "${PATH_DELIMITER}".`);

const bucketNameSchema = z
  .string()
  .trim()
  .min(1, "Enter a bucket name.")
  .min(BUCKET_NAME_MIN_LENGTH, `Must be at least ${BUCKET_NAME_MIN_LENGTH} characters.`)
  .max(BUCKET_NAME_MAX_LENGTH, `Must be at most ${BUCKET_NAME_MAX_LENGTH} characters.`)
  .regex(
    BUCKET_NAME_PATTERN,
    "Use only lowercase letters, numbers, dots (.) and hyphens (-), and start and end with a letter or number.",
  )
  .refine((name) => !name.includes(ADJACENT_DOTS), "Must not contain two adjacent dots.")
  .refine((name) => !IP_ADDRESS_PATTERN.test(name), "Must not be formatted as an IP address.");

const tagSchema = z.object({
  key: z.string(),
  value: z.string(),
  existing: z.boolean(),
  markedForRemoval: z.boolean().optional(),
});

const tagRulesSchema = z.object({
  key: z
    .string()
    .trim()
    .min(1, "Enter a tag key.")
    .max(TAG_KEY_MAX_LENGTH, `Tag keys can have up to ${TAG_KEY_MAX_LENGTH} characters.`)
    .refine(
      (key) => !key.toLowerCase().startsWith(AWS_TAG_KEY_PREFIX),
      `Tag keys can't start with ${AWS_TAG_KEY_PREFIX}.`,
    ),
  value: z
    .string()
    .max(TAG_VALUE_MAX_LENGTH, `Tag values can have up to ${TAG_VALUE_MAX_LENGTH} characters.`),
});

const tagsSchema = (limit: number, owner: string) =>
  z
    .array(tagRulesSchema)
    .max(limit, `${owner} can have up to ${limit} tags.`)
    .refine(
      (tags) => new Set(tags.map(({ key }) => key)).size === tags.length,
      "Tag keys must be unique.",
    );

// Cùng luật với TagEditor của console; MCP không có TagEditor nên cần schema riêng
export const bucketTagsSchema = tagsSchema(BUCKET_TAG_LIMIT, "A bucket");
export const objectTagsSchema = tagsSchema(OBJECT_TAG_LIMIT, "An object");

export const createBucketSchema = z.object({
  name: bucketNameSchema,
  versioning: z.enum([VERSIONING_STATUS.disabled, VERSIONING_STATUS.enabled]),
  tags: z.array(tagSchema),
  tagsValid: z.boolean().refine(Boolean, "Fix the tag errors above."),
  encryption: z.enum([ENCRYPTION_TYPES.sseS3, ENCRYPTION_TYPES.sseKms]),
  kmsKeyId: kmsKeyIdSchema,
});

export const createFolderSchema = z.object({ name: itemName });

export const renameSchema = (currentName: string) =>
  z.object({
    newName: itemName.refine((name) => name !== currentName, "Enter a different name."),
  });

export const transferSchema = (sourceBucket: string, sourcePrefix: string) =>
  z
    .object({
      destinationBucket: z.string().min(1, "Choose a bucket."),
      destinationFolder: z.string().trim(),
    })
    .refine(
      ({ destinationBucket, destinationFolder }) => {
        const destinationPrefix = destinationFolder ? asFolderKey(destinationFolder) : "";
        return destinationBucket !== sourceBucket || destinationPrefix !== sourcePrefix;
      },
      { message: "Pick a different destination.", path: ["destinationFolder"] },
    );

// Metadata travels in headers: browsers only accept Latin-1, AWS requires US-ASCII; keys must be header tokens
const HEADER_VALUE = /^[\x20-\x7E]*$/;
const HEADER_NAME = /^[A-Za-z0-9!#$%&'*+.^_`|~-]*$/;
const ASCII_ONLY = "Use ASCII characters only: S3 sends metadata as HTTP headers.";

export const metadataSchema = z.object({
  contentType: z.string().trim().regex(HEADER_VALUE, ASCII_ONLY),
  entries: z.array(
    z.object({
      key: z.string().trim().regex(HEADER_NAME, "Use letters, numbers and - _ . only, no spaces."),
      value: z.string().regex(HEADER_VALUE, ASCII_ONLY),
    }),
  ),
});

export const notificationSchema = (existingIds: string[], existingRules: NotificationRule[]) =>
  z
    .object({
      id: z
        .string()
        .trim()
        .refine((id) => !existingIds.includes(id), "A notification with this name already exists."),
      events: z.array(z.enum(NOTIFICATION_EVENT_TYPES)).min(1, "Choose at least one event type."),
      prefix: z.string().trim(),
      suffix: z.string().trim(),
      destination: enumOfKeys(NOTIFICATION_DESTINATIONS),
      arn: z.string().trim(),
    })
    .superRefine(({ destination, arn, events, prefix, suffix }, context) => {
      const addIssue = issueAdder(context);
      const overlap = overlappingRule(existingRules, { events, prefix, suffix });
      if (overlap) addIssue("prefix", overlapMessage(overlap));
      const target = NOTIFICATION_DESTINATIONS[destination];
      if (!target.arnPattern.test(arn)) {
        addIssue("arn", `Enter the ARN of a ${target.label.toLowerCase()}.`);
        return;
      }
      if (destination !== "lambda" && arn.endsWith(FIFO_SUFFIX))
        addIssue("arn", FIFO_NOTIFICATION_MESSAGES[destination]);
    });

const optionalDays = optionalWholeNumber(
  { min: MIN_LIFECYCLE_DAYS },
  `Enter a whole number of days, ${MIN_LIFECYCLE_DAYS} or more.`,
);

export const lifecycleSchema = (existingIds: string[]) =>
  z
    .object({
      id: z
        .string()
        .trim()
        .min(1, "Enter a rule name.")
        .refine((id) => !existingIds.includes(id), "A rule with this name already exists."),
      prefix: z.string().trim(),
      status: z.enum([LIFECYCLE_STATUS.enabled, LIFECYCLE_STATUS.disabled]),
      expireDays: optionalDays,
      noncurrentDays: optionalDays,
      abortDays: optionalDays,
      deleteExpiredMarkers: z.boolean(),
    })
    .superRefine((rule, context) => {
      const { expireDays, noncurrentDays, abortDays, deleteExpiredMarkers } = rule;
      const addIssue = issueAdder(context);
      if (!expireDays && !noncurrentDays && !abortDays && !deleteExpiredMarkers)
        addIssue("expireDays", "Set at least one action.");
      // S3 doesn't allow these two actions in the same rule
      if (expireDays && deleteExpiredMarkers)
        addIssue("deleteExpiredMarkers", "Can't be combined with expiring current versions.");
    });

export type LifecycleFormOutput = z.output<ReturnType<typeof lifecycleSchema>>;

// Minimal check: Floci accepts any policy, but real AWS rejects one missing these parts
const POLICY_EFFECTS = ["Allow", "Deny"] as const;

const policyStatement = z.looseObject({
  Effect: z.enum(POLICY_EFFECTS, { error: 'Each statement needs "Effect": "Allow" or "Deny".' }),
});

export const bucketPolicySchema = z.looseObject({
  Version: z.string({ error: 'Add "Version": "2012-10-17".' }),
  // Statement may be an object or an array
  Statement: z.preprocess(
    (statement) => (statement === undefined ? [] : [statement].flat()),
    z.array(policyStatement).min(1, "Add at least one statement."),
  ),
});

const optionalList = (key: string) =>
  z.array(z.string(), { error: `"${key}" must be a list of strings.` }).optional();

const MAX_AGE_MESSAGE = '"MaxAgeSeconds" must be a whole number, 0 or more.';

// Minimal check: S3 requires AllowedMethods and AllowedOrigins in every rule
const requiredList = (key: string) =>
  z
    .array(z.string(), { error: `Each rule needs "${key}": [...].` })
    .min(1, `"${key}" can't be empty.`);

/** Strict: the SDK drops unknown keys and writes a string as letters, so both are refused. */
export const corsRulesSchema = z
  .array(
    z.strictObject({
      ID: z.string({ error: '"ID" must be a string.' }).optional(),
      AllowedMethods: requiredList("AllowedMethods"),
      AllowedOrigins: requiredList("AllowedOrigins"),
      AllowedHeaders: optionalList("AllowedHeaders"),
      ExposeHeaders: optionalList("ExposeHeaders"),
      MaxAgeSeconds: z
        .number({ error: MAX_AGE_MESSAGE })
        .int(MAX_AGE_MESSAGE)
        .min(0, MAX_AGE_MESSAGE)
        .optional(),
    }),
    { error: "CORS rules are a JSON array." },
  )
  .min(1, "Add at least one rule.");

export const presignSchema = z.object({
  method: z.enum(PRESIGN_METHODS),
  expiresIn: z.string(),
});

export const versioningSchema = z.object({
  status: z.enum([VERSIONING_STATUS.enabled, VERSIONING_STATUS.suspended]),
});

export const uploadEncryptionSchema = z.object({
  encryption: z.enum([UPLOAD_ENCRYPTION.bucketDefault, UPLOAD_ENCRYPTION.sseKms]),
  kmsKeyId: kmsKeyIdSchema,
});

export type CreateBucketValues = Omit<z.output<typeof createBucketSchema>, "tags" | "tagsValid"> & {
  tags: KeyValue[];
};
