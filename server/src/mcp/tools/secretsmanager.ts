import type { DescribeSecretResponse } from "@aws-sdk/client-secrets-manager";
import { z } from "zod";
import { enumOfKeys, runEach, wholeNumberIn } from "@localconsole/core/shared";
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
import { APP_DATA_WARNING, ARN_PREFIX, LIST_METHOD, MCP_MAX_TEXT_CHARS } from "../constants.ts";
import {
  pageShape,
  renamedFormInput,
  required,
  requiredUnlessList,
  sentFields,
  toArn,
  withoutEmpty,
} from "../input.ts";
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

const GET_METHOD = "get";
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
    .object({
      method: z.enum([LIST_METHOD, GET_METHOD, VALUE_METHOD]),
      secret: secretName.optional().describe("Secret name or ARN. Required for get and value."),
      search: z.string().default("").describe("list: name contains this text."),
      ...pageShape,
    })
    .superRefine(requiredUnlessList("secret")),
  annotations: READ_ONLY,
  handler: async ({ method, secret, search, limit, nextToken }, context) => {
    const { secretsmanager } = context.services;

    if (method === LIST_METHOD) {
      const needle = search.toLowerCase();
      const matching = (await secretsmanager.listSecrets()).filter(({ Name }) =>
        (Name ?? "").toLowerCase().includes(needle),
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

const createSecret = defineTool({
  name: "secretsmanager_create_secret",
  description:
    "Creates a Secrets Manager secret, like Store a new secret in the console. type keyValue saves entries as a JSON object; plaintext saves the text as typed. kmsKeyId is a KMS key ID, alias or ARN; empty uses aws/secretsmanager.",
  inputSchema: renamedFormInput(
    createSecretSchema,
    CREATE_SECRET_DEFAULTS,
    {},
    { name: { to: "secret", describe: "Secret name, like app/dev/db." } },
  ),
  annotations: CREATES,
  handler: async ({ name, description, kmsKeyId, ...value }, context) => {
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
  description: `Changes a Secrets Manager secret; only the fields you send change. Value: type keyValue with entries, or type plaintext with plaintext; the old value stays as version AWSPREVIOUS (one version only). rotation: function (name or ARN) and schedule (days from ${ROTATION_DAYS.min} to ${ROTATION_DAYS.max}, or a rate(…) / cron(…) expression); fields left out keep their current value, and rotation turns on unless enabled is false. The name and KMS key can't change.`,
  inputSchema: z
    .strictObject({
      secret: secretName,
      description: descriptionSchema.shape.description.optional(),
      type: enumOfKeys(SECRET_TYPES).optional().describe("Type of the new value."),
      entries: keyValueSchema.shape.entries.optional().describe("keyValue: [{ key, value }]."),
      plaintext: plaintextSchema.shape.plaintext.optional().describe("plaintext: the text."),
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
    .superRefine(({ type, entries, plaintext }, context) => {
      const sent = type === "keyValue" ? entries !== undefined : plaintext !== undefined;
      if ((type && !sent) || (!type && (entries !== undefined || plaintext !== undefined)))
        context.addIssue({
          code: "custom",
          path: ["type"],
          message: "Send type keyValue with entries, or type plaintext with plaintext.",
        });
    }),
  annotations: UPDATES,
  handler: async ({ secret, description, type, entries, plaintext, rotation }, context) => {
    const { secretsmanager } = context.services;
    const current = await secretsmanager.getSecret(secret);

    const value =
      type === "keyValue" ? textOfKeyValue(keyValueSchema.parse({ entries }).entries) : plaintext;

    const rotationValues =
      rotation &&
      rotationSchema.parse({
        ...rotationFormValues(current),
        ...sentFields({
          enabled: rotation.enabled ?? true,
          lambdaArn:
            rotation.function && (await toArn(context.services, "lambda", rotation.function)),
        }),
        ...(rotation.schedule !== undefined && scheduleFields(rotation.schedule)),
      });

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
