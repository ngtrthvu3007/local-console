import { z } from "zod";
import { kmsKeyArnSchema } from "#services/kms/schemas.ts";
import { byteLength, formatBytes } from "#shared/utils/format.ts";
import { jsonObjectError } from "#shared/utils/json.ts";
import {
  enumOfKeys,
  isDuplicateAt,
  isWholeNumberIn,
  nameText,
  numericText,
  wholeNumberIn,
  issueAdder,
  type AddIssue,
} from "#shared/validation/schemas.ts";
import {
  ASYNC_EVENT_AGE_SECONDS,
  ASYNC_RETRY_ATTEMPTS,
  DESCRIPTION_MAX_LENGTH,
  DESTINATION_KINDS,
  ENVIRONMENT_KEY_PATTERN,
  FILTER_PATTERN_LIMIT,
  ON_FAILURE_KIND_IDS,
  ENVIRONMENT_MAX_BYTES,
  FUNCTION_NAME_MAX_LENGTH,
  FUNCTION_NAME_PATTERN,
  MEMORY_LIMITS_MB,
  RESERVED_ENVIRONMENT_KEYS,
  RUNTIMES,
  S3_TRIGGER_EVENTS,
  SQS_BATCH_SIZE,
  DEFAULT_RUNTIME,
  DEFAULT_STARTING_POSITION,
  STARTING_POSITIONS,
  STREAM_BATCH_SIZE,
  STREAM_RECORD_AGE_SECONDS,
  STREAM_RETRY_ATTEMPTS,
  TIMEOUT_LIMITS_SECONDS,
  TRIGGER_SOURCES,
} from "./constants.ts";

import {
  DEFAULT_MAPPING_OPTIONS,
  type MappingOptions,
  type MappingSource,
} from "./mappingOptions.ts";

const memorySchema = wholeNumberIn(MEMORY_LIMITS_MB, "MB");
const timeoutSchema = wholeNumberIn(TIMEOUT_LIMITS_SECONDS, "seconds");
const handlerSchema = z.string().trim().min(1, "Enter a handler.");

const environmentEntriesSchema = z
  .array(z.object({ key: z.string().trim(), value: z.string() }))
  .superRefine((entries, context) => {
    const addIssue = issueAdder(context);
    const keys = entries.map(({ key }) => key);

    keys.forEach((key, index) => {
      const message = !key
        ? "Enter a key."
        : !ENVIRONMENT_KEY_PATTERN.test(key)
          ? "Start with a letter; use only letters, numbers and underscores."
          : RESERVED_ENVIRONMENT_KEYS.includes(key)
            ? "Reserved by Lambda."
            : isDuplicateAt(keys, index)
              ? "Duplicate key."
              : undefined;

      if (message) addIssue([index, "key"], message);
    });

    const totalBytes = entries.reduce(
      (total, entry) => total + byteLength(entry.key) + byteLength(entry.value),
      0,
    );

    if (totalBytes > ENVIRONMENT_MAX_BYTES)
      addIssue([], `All variables together must be at most ${formatBytes(ENVIRONMENT_MAX_BYTES)}.`);
  });

export const createFunctionSchema = z.object({
  name: nameText(
    "a function name",
    FUNCTION_NAME_MAX_LENGTH,
    FUNCTION_NAME_PATTERN,
    "Use only letters, numbers, hyphens (-) and underscores (_).",
  ),
  runtime: z.enum(RUNTIMES),
  memory: memorySchema,
  timeout: timeoutSchema,
  environment: environmentEntriesSchema,
});

export const CREATE_FUNCTION_DEFAULTS = {
  runtime: DEFAULT_RUNTIME,
  memory: String(MEMORY_LIMITS_MB.default),
  timeout: String(TIMEOUT_LIMITS_SECONDS.default),
  environment: [],
} satisfies Omit<z.input<typeof createFunctionSchema>, "name">;

export const generalConfigurationSchema = z.object({
  description: z
    .string()
    .trim()
    .max(DESCRIPTION_MAX_LENGTH, `Must be at most ${DESCRIPTION_MAX_LENGTH} characters.`),
  memory: memorySchema,
  timeout: timeoutSchema,
  runtime: z.string().min(1, "Choose a runtime."),
  handler: handlerSchema,
});

export const environmentSchema = z.object({
  entries: environmentEntriesSchema,
  kmsKeyArn: kmsKeyArnSchema,
});

const startingPositionSchema = enumOfKeys(STARTING_POSITIONS);

const streamBatchSizeSchema = wholeNumberIn(STREAM_BATCH_SIZE, "records");

export const mappingOptionsShape = {
  filterPatterns: z.array(
    z.strictObject({
      pattern: z.string().describe('JSON filter pattern, e.g. {"body":{"level":["high"]}}'),
    }),
  ),
  reportBatchFailures: z.boolean(),
  retryAttempts: numericText(),
  maxRecordAge: numericText(),
  onFailureKind: z.enum(ON_FAILURE_KIND_IDS),
  onFailureArn: z.string(),
};

// Empty patterns are skipped; Floci rejects bad filter syntax (in valid JSON) on save
export function mappingOptionsIssues(
  source: MappingSource,
  values: MappingOptions,
  addIssue: AddIssue,
) {
  values.filterPatterns.forEach(({ pattern }, index) => {
    const error = pattern.trim()
      ? jsonObjectError(pattern, "A filter pattern is a JSON object.")
      : undefined;

    if (error) addIssue(["filterPatterns", index, "pattern"], error);
  });

  if (values.filterPatterns.length > FILTER_PATTERN_LIMIT)
    addIssue(["filterPatterns"], `Use at most ${FILTER_PATTERN_LIMIT} patterns.`);
  if (source === "sqs") return;

  if (!isWholeNumberIn(values.retryAttempts, STREAM_RETRY_ATTEMPTS))
    addIssue(
      ["retryAttempts"],
      `Enter a whole number from ${STREAM_RETRY_ATTEMPTS.min} to ${STREAM_RETRY_ATTEMPTS.max} (${STREAM_RETRY_ATTEMPTS.min} retries until the record expires).`,
    );

  const validAge =
    Number(values.maxRecordAge) === STREAM_RECORD_AGE_SECONDS.forever ||
    isWholeNumberIn(values.maxRecordAge, STREAM_RECORD_AGE_SECONDS);

  if (!validAge)
    addIssue(
      ["maxRecordAge"],
      `Enter ${STREAM_RECORD_AGE_SECONDS.forever} or a whole number of seconds from ${STREAM_RECORD_AGE_SECONDS.min} to ${STREAM_RECORD_AGE_SECONDS.max}.`,
    );

  if (values.onFailureKind !== "none" && !values.onFailureArn)
    addIssue(["onFailureArn"], `Choose a ${values.onFailureKind === "sqs" ? "queue" : "topic"}.`);
}

export const triggerSchema = z
  .object({
    source: enumOfKeys(TRIGGER_SOURCES),
    bucket: z.string(),
    events: z.array(z.enum(S3_TRIGGER_EVENTS)),
    prefix: z.string().trim(),
    suffix: z.string().trim(),
    queueArn: z.string().trim(),
    table: z.string(),
    stream: z.string(),
    startingPosition: startingPositionSchema,
    batchSize: numericText(),
    enabled: z.boolean(),
    ...mappingOptionsShape,
  })
  .superRefine((values, context) => {
    const addIssue = issueAdder(context);

    if (values.source === "s3") {
      if (!values.bucket) addIssue(["bucket"], "Choose a bucket.");
      if (!values.events.length) addIssue(["events"], "Choose at least one event type.");
      return;
    }

    if (values.source === "dynamodb" || values.source === "kinesis") {
      if (values.source === "dynamodb" && !values.table)
        addIssue(["table"], "Choose a table with a stream.");
      if (values.source === "kinesis" && !values.stream)
        addIssue(["stream"], "Choose a data stream.");
      const batchSize = streamBatchSizeSchema.safeParse(values.batchSize);
      if (!batchSize.success) addIssue(["batchSize"], batchSize.error.issues[0].message);
      mappingOptionsIssues("dynamodb", values, addIssue);
      return;
    }

    if (!values.queueArn) addIssue(["queueArn"], "Choose a queue.");
    const batchSize = wholeNumberIn(SQS_BATCH_SIZE, "records").safeParse(values.batchSize);
    if (!batchSize.success) addIssue(["batchSize"], batchSize.error.issues[0].message);
    mappingOptionsIssues("sqs", values, addIssue);
  });

export const ADD_TRIGGER_DEFAULTS = {
  source: "s3",
  bucket: "",
  events: [S3_TRIGGER_EVENTS[0]],
  prefix: "",
  suffix: "",
  queueArn: "",
  table: "",
  stream: "",
  startingPosition: DEFAULT_STARTING_POSITION,
  batchSize: String(SQS_BATCH_SIZE.default),
  enabled: true,
  ...DEFAULT_MAPPING_OPTIONS,
} satisfies z.input<typeof triggerSchema>;

export const streamTriggerSchema = z
  .object({
    functionName: z.string().min(1, "Choose a function."),
    startingPosition: startingPositionSchema,
    batchSize: streamBatchSizeSchema,
    enabled: z.boolean(),
    ...mappingOptionsShape,
  })
  .superRefine((values, context) => mappingOptionsIssues("dynamodb", values, issueAdder(context)));

export const STREAM_TRIGGER_DEFAULTS = {
  functionName: "",
  startingPosition: DEFAULT_STARTING_POSITION,
  batchSize: String(STREAM_BATCH_SIZE.default),
  enabled: true,
  ...DEFAULT_MAPPING_OPTIONS,
} satisfies z.input<typeof streamTriggerSchema>;

export const editTriggerSchema = (source: MappingSource) =>
  z
    .object({
      batchSize: wholeNumberIn(source === "sqs" ? SQS_BATCH_SIZE : STREAM_BATCH_SIZE, "records"),
      ...mappingOptionsShape,
    })
    .superRefine((values, context) => mappingOptionsIssues(source, values, issueAdder(context)));

export type TriggerFormOutput = z.output<typeof triggerSchema>;

export const testEventNameSchema = (existingNames: string[]) =>
  z
    .string()
    .trim()
    .min(1, "Enter an event name to save it.")
    .refine((name) => !existingNames.includes(name), "An event with this name already exists.");

export const asyncInvocationSchema = z
  .object({
    retryAttempts: wholeNumberIn(ASYNC_RETRY_ATTEMPTS, "retries"),
    maxEventAge: wholeNumberIn(ASYNC_EVENT_AGE_SECONDS, "seconds"),
    onSuccessKind: enumOfKeys(DESTINATION_KINDS),
    onSuccessArn: z.string(),
    onFailureKind: enumOfKeys(DESTINATION_KINDS),
    onFailureArn: z.string(),
  })
  .superRefine((values, context) => {
    const add = issueAdder(context);
    if (values.onSuccessKind !== "none" && !values.onSuccessArn)
      add(["onSuccessArn"], "Choose a destination.");
    if (values.onFailureKind !== "none" && !values.onFailureArn)
      add(["onFailureArn"], "Choose a destination.");
  });
