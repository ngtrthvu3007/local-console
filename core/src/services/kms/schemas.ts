import { z } from "zod";
import { byteLength } from "#shared/utils/format.ts";
import { enumOfKeys, issueAdder } from "#shared/validation/schemas.ts";
import {
  ALIAS_PREFIX,
  AWS_ALIAS_PREFIX,
  CRYPTO_INPUT_MAX_BYTES,
  KEY_ARN_PREFIX,
  KEY_SPECS,
  KEY_TYPES,
  KEY_USAGES,
  PENDING_WINDOW_DAYS,
  SYMMETRIC_SPEC,
  type KeySpecValue,
} from "./constants.ts";
import { normalizeAlias } from "./keys.ts";

const AWS_ALIAS_ERROR = `Can't start with ${AWS_ALIAS_PREFIX}: AWS reserves it.`;

const aliasName = z
  .string()
  .trim()
  .transform((name) => (name ? normalizeAlias(name) : ""))
  .refine((name) => !name.startsWith(AWS_ALIAS_PREFIX), AWS_ALIAS_ERROR);

export const specsFor = (type: string, usage: string): readonly KeySpecValue[] => {
  if (type === "symmetric") return KEY_SPECS.symmetric;
  if (type === "hmac") return KEY_SPECS.hmac;
  return usage === KEY_USAGES.sign ? KEY_SPECS.sign : KEY_SPECS.encrypt;
};

export const createKeySchema = (existing: readonly string[]) =>
  z
    .object({
      type: enumOfKeys(KEY_TYPES),
      usage: z.enum([KEY_USAGES.encrypt, KEY_USAGES.sign, KEY_USAGES.mac]),
      // Union of the KeySpecs in constants (encryption RSA specs live in the sign list) to match the SDK KeySpec type
      spec: z.enum([...KEY_SPECS.symmetric, ...KEY_SPECS.sign, ...KEY_SPECS.hmac]),
      // Floci accepts duplicate aliases, so block names another key already uses
      alias: aliasName.refine(
        (name) => !name || !existing.includes(name),
        "This alias already exists.",
      ),
      description: z.string().trim(),
    })
    .superRefine((form, context) => {
      if (!specsFor(form.type, form.usage).includes(form.spec))
        issueAdder(context)("spec", "Choose a key spec.");
    });

export type CreateKeyForm = z.input<ReturnType<typeof createKeySchema>>;
export type NewKey = z.output<ReturnType<typeof createKeySchema>>;

export const CREATE_KEY_DEFAULTS: CreateKeyForm = {
  type: "symmetric",
  usage: KEY_USAGES.encrypt,
  spec: SYMMETRIC_SPEC,
  alias: "",
  description: "",
};

// Floci accepts duplicate alias names, so the form blocks them
export const aliasSchema = (existing: readonly string[]) =>
  z.object({
    name: aliasName
      .refine(Boolean, "Enter an alias name.")
      .refine((name) => !existing.includes(name), "This alias already exists."),
  });

export const scheduleDeletionSchema = z.object({
  days: z.coerce
    .number()
    .int()
    .min(PENDING_WINDOW_DAYS.min, `Must be at least ${PENDING_WINDOW_DAYS.min} days.`)
    .max(PENDING_WINDOW_DAYS.max, `Must be at most ${PENDING_WINDOW_DAYS.max} days.`),
});

export const tryItInputSchema = z
  .string()
  .min(1, "Enter a value.")
  .refine(
    (text) => byteLength(text) <= CRYPTO_INPUT_MAX_BYTES,
    `Must be at most ${CRYPTO_INPUT_MAX_BYTES} bytes.`,
  );

// Pasted ciphertext / signatures / MACs are base64 and longer than the plaintext, so the 4096 limit doesn't apply
export const ciphertextSchema = z.string().trim().min(1, "Enter a value.");

export const descriptionSchema = z.object({ description: z.string().trim() });

// "Enter a key…" chosen but left empty: invalid, so the form shows an error instead of silently using the default key
export const KEY_PENDING = "key-pending";

// Lambda only accepts an ARN for KMSKeyArn
export const kmsKeyArnSchema = z
  .string()
  .trim()
  .refine((value) => value === "" || value.startsWith(KEY_ARN_PREFIX), "Enter a KMS key ARN.");

// Resources created via CLI (put-parameter --key-id …) may store a plain key ID (UUID)
const KEY_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// "" = the service's default key. KeySelect sends key ARNs; an alias is what resources created outside the console
// may store (e.g. SSM parameter: alias/aws/ssm)
export const kmsKeyIdSchema = z
  .string()
  .trim()
  .refine(
    (value) =>
      value === "" ||
      value.startsWith(KEY_ARN_PREFIX) ||
      value.startsWith(ALIAS_PREFIX) ||
      KEY_ID_PATTERN.test(value),
    "Enter a KMS key ID, ARN or alias.",
  );
