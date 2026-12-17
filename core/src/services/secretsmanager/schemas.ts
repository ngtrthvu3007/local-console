import { z } from "zod";
import { kmsKeyIdSchema } from "#services/kms/schemas.ts";
import type { DescribeSecretResponse, RotationRulesType } from "@aws-sdk/client-secrets-manager";
import {
  enumOfKeys,
  isDuplicateAt,
  isWholeNumberIn,
  issueAdder,
} from "#shared/validation/schemas.ts";
import {
  DEFAULT_ROTATION_DAYS,
  ROTATION_DAYS,
  ROTATION_RATE_PATTERN,
  SCHEDULE_EXPRESSION_PATTERN,
  SCHEDULE_TYPES,
  SECRET_NAME_MAX_LENGTH,
  SECRET_NAME_PATTERN,
  SECRET_TYPES,
  rotationRate,
} from "./constants.ts";

// Keys aren't trimmed: saving must keep the exact key name the app reads
const entrySchema = z.strictObject({ key: z.string(), value: z.string() });

const addKeyIssues = (entries: readonly { key: string }[], context: z.RefinementCtx) => {
  const keys = entries.map(({ key }) => key);

  keys.forEach((key, index) => {
    const message = !key.trim()
      ? "Enter a key."
      : isDuplicateAt(keys, index)
        ? "Duplicate key."
        : undefined;

    if (message) issueAdder(context)(["entries", index, "key"], message);
  });
};

export const keyValueSchema = z
  .object({ entries: z.array(entrySchema) })
  .superRefine(({ entries }, context) => addKeyIssues(entries, context));

export const createSecretSchema = z
  .object({
    type: enumOfKeys(SECRET_TYPES),
    entries: z.array(entrySchema),
    plaintext: z.string(),
    name: z.string().trim(),
    description: z.string().trim(),
    kmsKeyId: kmsKeyIdSchema,
  })
  .superRefine(({ type, entries, name }, context) => {
    const nameIssue = !name
      ? "Enter a secret name."
      : name.length > SECRET_NAME_MAX_LENGTH
        ? `Must be at most ${SECRET_NAME_MAX_LENGTH} characters.`
        : !SECRET_NAME_PATTERN.test(name)
          ? "Use only letters, numbers and / _ + = . @ -"
          : undefined;

    if (nameIssue) issueAdder(context)("name", nameIssue);
    if (type === "keyValue") addKeyIssues(entries, context);
  });

export type CreateSecretForm = z.input<typeof createSecretSchema>;

export const CREATE_SECRET_DEFAULTS: CreateSecretForm = {
  type: "keyValue",
  entries: [],
  plaintext: "",
  name: "",
  description: "",
  kmsKeyId: "",
};

export const descriptionSchema = z.object({ description: z.string().trim() });

export const plaintextSchema = z.object({ plaintext: z.string() });

export const rotationSchema = z
  .object({
    enabled: z.boolean(),
    lambdaArn: z.string(),
    scheduleType: enumOfKeys(SCHEDULE_TYPES),
    days: z.string().trim(),
    expression: z.string().trim(),
  })
  .superRefine(({ enabled, lambdaArn, scheduleType, days, expression }, context) => {
    if (!enabled) return;
    const addIssue = issueAdder(context);
    if (!lambdaArn) addIssue("lambdaArn", "Choose a function.");
    if (scheduleType === "days" && !isWholeNumberIn(days, ROTATION_DAYS))
      addIssue("days", `Enter a whole number from ${ROTATION_DAYS.min} to ${ROTATION_DAYS.max}.`);
    if (scheduleType === "expression" && !SCHEDULE_EXPRESSION_PATTERN.test(expression))
      addIssue("expression", "Enter a rate(…) or cron(…) expression.");
  })
  .transform((values) => ({
    ...values,
    scheduleExpression:
      values.scheduleType === "days" ? rotationRate(Number(values.days)) : values.expression,
  }));

type RotationForm = z.input<typeof rotationSchema>;
export type RotationValues = z.output<typeof rotationSchema>;

// Saved schedule: ScheduleExpression, or AutomaticallyAfterDays (CDK) converted to rate(N days)
export function scheduleOf(rules: RotationRulesType = {}): string | undefined {
  if (rules.ScheduleExpression) return rules.ScheduleExpression;
  return rules.AutomaticallyAfterDays ? rotationRate(rules.AutomaticallyAfterDays) : undefined;
}

export function rotationFormValues(secret: DescribeSecretResponse): RotationForm {
  const schedule = scheduleOf(secret.RotationRules);
  const days = schedule && ROTATION_RATE_PATTERN.exec(schedule)?.[1];

  return {
    enabled: Boolean(secret.RotationEnabled),
    lambdaArn: secret.RotationLambdaARN ?? "",
    scheduleType: schedule && !days ? "expression" : "days",
    days: days || DEFAULT_ROTATION_DAYS,
    expression: days ? "" : (schedule ?? ""),
  };
}
