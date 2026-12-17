import type { DescribeSecretResponse } from "@aws-sdk/client-secrets-manager";
import { z } from "zod";
import { containsText, enumOfKeys, runEach, wholeNumberIn } from "@localconsole/core/shared";
import {
  CREATE_SECRET_DEFAULTS,
  createSecretSchema,
  descriptionSchema,
  keyValueOf,
  keyValueSchema,
  plaintextSchema,
  RECOVERY_DAYS,
  ROTATION_DAYS,
  ROTATION_STARTED_MESSAGE,
  rotationFormValues,
  rotationSchema,
  scheduleOf,
  SECRET_TYPES,
  SECRETS_SERVICE_ID,
  secretsRoutes,
  secretValueOf,
  textOfKeyValue,
} from "@localconsole/core/secretsmanager";
import {
  APP_DATA_WARNING,
  ARN_PREFIX,
  GET_METHOD,
  LIST_METHOD,
  MCP_MAX_TEXT_CHARS,
} from "../constants.ts";
import {
  onlyWith,
  pageShape,
  parseForm,
  required,
  requiredUnlessList,
  sentFields,
  withoutEmpty,
} from "../input.ts";
import { checkKmsKey, toArn } from "../references.ts";
import { bulkResult, ok, page, tooLargeForMcp } from "../result.ts";
import {
  CREATES,
  defineTool,
  DESTROYS,
  READ_ONLY,
  UPDATES,
  type ToolContext,
  type ToolGroup,
} from "../tool.ts";

const ROTATION_INPUT = {
  lambdaArn: "rotation.function",
  days: "rotation.schedule",
  expression: "rotation.schedule",
};

const VALUE_METHOD = "value";
const VALUE_LABEL = "Secret value";
const DAYS_PATTERN = /^\d+$/;

const secretName = z
  .string()
  .trim()
  .min(1, "Enter a secret name.")
  .describe("Secret name or ARN, like app/dev/db.");

const secretUrl = ({ consoleUrl }: ToolContext, secret: string) =>
  consoleUrl(
    secret.startsWith(ARN_PREFIX)
      ? secretsRoutes.secretOfArn(secret)
      : secretsRoutes.secret(secret),
  );

const rotationOf = (secret: DescribeSecretResponse) => {
  const { scheduleType, days, expression } = rotationFormValues(secret);
  return withoutEmpty({
    enabled: Boolean(secret.RotationEnabled),
    function: secret.RotationLambdaARN,
    schedule:
      scheduleOf(secret.RotationRules) && (scheduleType === "days" ? Number(days) : expression),
  });
};

const scheduleFields = (schedule: string | number) => {
  const text = String(schedule).trim();
  return DAYS_PATTERN.test(text)
    ? { scheduleType: "days" as const, days: text }
    : { scheduleType: "expression" as const, expression: text };
};

const readSecret = defineTool({
  name: "secretsmanager_read_secret",
  description: `Reads Secrets Manager secrets. method list: names containing search, without values (secrets scheduled for deletion are left out); get: details and rotation, without the value; value: the secret value, which enters your context (keyValue entries for a flat JSON object of strings, otherwise plaintext as stored). ${APP_DATA_WARNING}`,
  inputSchema: z
    .strictObject({
      method: z.enum([LIST_METHOD, GET_METHOD, VALUE_METHOD]),
      secret: secretName.optional().describe("Secret name or ARN. Required for get and value."),
      search: z.string().default("").describe("list: name contains this text."),
      ...pageShape,
    })
    .superRefine(requiredUnlessList("secret"))
    .superRefine(onlyWith("method", { search: [LIST_METHOD] })),
  annotations: READ_ONLY,
  handler: async ({ method, secret, search, limit, nextToken }, context) => {
    const { secretsmanager } = context.services;

    if (method === LIST_METHOD) {
      const matching = (await secretsmanager.listSecrets()).filter(({ Name }) =>
        containsText([Name], search),
      );
      const { items, ...rest } = page(matching, limit, nextToken);

      return ok(
        {
          ...rest,
          items: items.map((item) =>
            withoutEmpty({
              name: item.Name,
              description: item.Description,
              lastChangedDate: item.LastChangedDate,
              rotationEnabled: Boolean(item.RotationEnabled),
            }),
          ),
        },
        context.consoleUrl(secretsRoutes.secrets),
      );
    }

    const target = required(secret, "secret");
    const url = secretUrl(context, target);

    if (method === GET_METHOD) {
      const details = await secretsmanager.getSecret(target);

      return ok(
        withoutEmpty({
          name: details.Name,
          arn: details.ARN,
          description: details.Description,
          kmsKeyId: details.KmsKeyId,
          lastChangedDate: details.LastChangedDate,
          lastRotatedDate: details.LastRotatedDate,
          deletedDate: details.DeletedDate,
          rotation: rotationOf(details),
        }),
        url,
      );
    }

    const { Name, SecretString, SecretBinary } = await secretsmanager.getSecretValue(target);
    if (SecretString === undefined && SecretBinary) return ok({ name: Name, binary: true }, url);

    const text = SecretString ?? "";
    if (text.length > MCP_MAX_TEXT_CHARS) throw tooLargeForMcp(VALUE_LABEL, url);
    const entries = keyValueOf(text);

    return ok(
      entries
        ? { name: Name, type: "keyValue", entries }
        : { name: Name, type: "plaintext", plaintext: text },
      url,
    );
  },
});

const valueFields = {
  type: enumOfKeys(SECRET_TYPES).optional().describe("Default: the type of the field you send."),
  entries: keyValueSchema.shape.entries
    .min(1, "Send at least one entry.")
    .optional()
    .describe("keyValue: [{ key, value }]."),
  plaintext: plaintextSchema.shape.plaintext.optional().describe("plaintext: the text."),
};

type ValueInput = z.output<z.ZodObject<typeof valueFields>>;

const valueTypeOf = ({ entries }: ValueInput) => (entries ? "keyValue" : "plaintext");

const checkValue =
  ({ isRequired }: { isRequired: boolean }) =>
  ({ type, entries, plaintext }: ValueInput, context: z.RefinementCtx) => {
    const sentCount = [entries, plaintext].filter((value) => value !== undefined).length;
    const sentType = valueTypeOf({ entries });
    const isOneValue = sentCount === 1 && (type ?? sentType) === sentType;
    const isLeftOut = !isRequired && sentCount === 0 && type === undefined;
    if (isOneValue || isLeftOut) return;

    context.addIssue({
      code: "custom",
      message: "Send entries (type keyValue) or plaintext (type plaintext).",
    });
  };

const createSecret = defineTool({
  name: "secretsmanager_create_secret",
  description:
    "Creates a Secrets Manager secret, like Store a new secret in the console. Send entries, saved as a JSON object, or plaintext, saved as typed. kmsKeyId is a KMS key ID, alias or ARN; empty uses aws/secretsmanager.",
  inputSchema: z
    .strictObject({
      secret: secretName.describe("Secret name, like app/dev/db."),
      description: createSecretSchema.shape.description.optional(),
      kmsKeyId: createSecretSchema.shape.kmsKeyId.optional(),
      ...valueFields,
    })
    .superRefine(checkValue({ isRequired: true })),
  annotations: CREATES,
  handler: async ({ secret, ...fields }, context) => {
    const { name, description, kmsKeyId, ...value } = parseForm(
      createSecretSchema,
      {
        ...CREATE_SECRET_DEFAULTS,
        ...sentFields(fields),
        type: valueTypeOf(fields),
        name: secret,
      },
      { name: "secret" },
    );
    await checkKmsKey(context.services, kmsKeyId);
    const { ARN } = await context.services.secretsmanager.createSecret({
      name,
      description,
      kmsKeyId,
      value: secretValueOf(value),
    });

    return ok({ secret: name, arn: ARN }, secretUrl(context, name));
  },
});

const updateSecret = defineTool({
  name: "secretsmanager_update_secret",
  description: `Changes a Secrets Manager secret; only the fields you send change. Value: entries (replaces all entries) or plaintext; the old value stays as version AWSPREVIOUS (one version only). rotation: function (name or ARN) and schedule (days from ${ROTATION_DAYS.min} to ${ROTATION_DAYS.max}, or a rate(…) / cron(…) expression); fields left out keep their current value, and rotation turns on unless enabled is false. The name and KMS key can't change.`,
  inputSchema: z
    .strictObject({
      secret: secretName,
      description: descriptionSchema.shape.description.optional(),
      ...valueFields,
      rotation: z
        .strictObject({
          enabled: z.boolean().optional(),
          function: z.string().trim().min(1).optional().describe("Rotation function: name or ARN."),
          schedule: z
            .union([z.number(), z.string()])
            .optional()
            .describe(
              `Days from ${ROTATION_DAYS.min} to ${ROTATION_DAYS.max}, or rate(…) / cron(…).`,
            ),
        })
        .optional(),
    })
    .superRefine(checkValue({ isRequired: false })),
  annotations: UPDATES,
  handler: async ({ secret, description, entries, plaintext, rotation }, context) => {
    const { secretsmanager } = context.services;
    const current = await secretsmanager.getSecret(secret);

    const value = entries ? textOfKeyValue(keyValueSchema.parse({ entries }).entries) : plaintext;

    const rotationValues =
      rotation &&
      parseForm(
        rotationSchema,
        {
          ...rotationFormValues(current),
          ...sentFields({
            enabled: rotation.enabled ?? true,
            lambdaArn:
              rotation.function && (await toArn(context.services, "lambda", rotation.function)),
          }),
          ...(rotation.schedule !== undefined && scheduleFields(rotation.schedule)),
        },
        ROTATION_INPUT,
      );

    if (description !== undefined) await secretsmanager.updateDescription(secret, description);
    if (value !== undefined) await secretsmanager.putSecretValue(secret, value);
    if (rotationValues)
      await secretsmanager.saveRotation(secret, rotationValues, Boolean(current.RotationEnabled));

    return ok({ secret }, secretUrl(context, secret));
  },
});

const rotateSecret = defineTool({
  name: "secretsmanager_rotate_secret",
  description:
    "Rotates a secret now with its rotation function, like Rotate secret immediately in the console. Floci runs the rotation in the background and doesn't report the function's errors: read the value again, and the function's logs if it didn't change. Right after rotation is turned on, the function's test step may still run (\"A previous rotation isn't complete\"): try again a few seconds later.",
  inputSchema: z.strictObject({ secret: secretName }),
  annotations: UPDATES,
  handler: async ({ secret }, context) => {
    await context.services.secretsmanager.rotateNow(secret);
    return ok({ secret, message: ROTATION_STARTED_MESSAGE }, secretUrl(context, secret));
  },
});

const deleteSecret = defineTool({
  name: "secretsmanager_delete_secret",
  description: `Schedules Secrets Manager secrets for deletion after recoveryDays (${RECOVERY_DAYS.min}–${RECOVERY_DAYS.max}). They leave the list at once and can't be read or changed; the console can't restore them.`,
  inputSchema: z.strictObject({
    secrets: z.array(secretName).min(1),
    recoveryDays: wholeNumberIn(RECOVERY_DAYS)
      .default(RECOVERY_DAYS.default)
      .describe("Days before the secrets are deleted for good."),
  }),
  annotations: DESTROYS,
  handler: async ({ secrets, recoveryDays }, context) =>
    bulkResult(
      await runEach(
        secrets,
        (name) => name,
        (name) => context.services.secretsmanager.deleteSecret({ name, recoveryDays }),
      ),
      context.consoleUrl(secretsRoutes.secrets),
    ),
});

export const SECRETSMANAGER_TOOLS: ToolGroup = {
  id: SECRETS_SERVICE_ID,
  tools: [readSecret, createSecret, updateSecret, rotateSecret, deleteSecret],
};
