import type { KeyMetadata } from "@aws-sdk/client-kms";
import { z } from "zod";
import {
  aliasNames,
  aliasSchema,
  CANCEL_DELETION_NOTE,
  ciphertextSchema,
  CREATE_KEY_DEFAULTS,
  createKeySchema,
  descriptionSchema,
  KEY_ACTIONS,
  KEY_MANAGERS,
  KEY_SPECS,
  KEY_STATES,
  KEY_TABS,
  KEY_USAGES,
  KMS_SERVICE_ID,
  kmsRoutes,
  normalizeAlias,
  OTHER_SERVICES_NOTE,
  PENDING_WINDOW_DAYS,
  preferredRsaAlgorithm,
  scheduleDeletionSchema,
  specsFor,
  SYMMETRIC_SPEC,
  tryItInputSchema,
  USAGE_OF_TYPE,
  type KeyRow,
} from "@localconsole/core/kms";
import { enumOfKeys, runEach } from "@localconsole/core/shared";
import { GET_METHOD, LIST_METHOD } from "../constants.ts";
import {
  onlyWith,
  pageShape,
  parseForm,
  required,
  requiredUnlessList,
  withoutEmpty,
} from "../input.ts";
import { bulkResult, ok, page, withHint } from "../result.ts";
import {
  CREATES,
  defineTool,
  DESTROYS,
  READ_ONLY,
  UPDATES,
  type ToolContext,
  type ToolGroup,
} from "../tool.ts";

const CRYPTO_METHODS = {
  encrypt: "encrypt",
  decrypt: "decrypt",
  generateDataKey: "generate_data_key",
  sign: "sign",
  verify: "verify",
  generateMac: "generate_mac",
  verifyMac: "verify_mac",
} as const;
type CryptoMethod = (typeof CRYPTO_METHODS)[keyof typeof CRYPTO_METHODS];

const INPUT_SCHEMA_OF_METHOD: Partial<Record<string, z.ZodType<string>>> = {
  [CRYPTO_METHODS.encrypt]: tryItInputSchema,
  [CRYPTO_METHODS.decrypt]: ciphertextSchema,
  [CRYPTO_METHODS.sign]: tryItInputSchema,
  [CRYPTO_METHODS.verify]: tryItInputSchema,
  [CRYPTO_METHODS.generateMac]: tryItInputSchema,
  [CRYPTO_METHODS.verifyMac]: tryItInputSchema,
};
const PROOF_OF_METHOD: Partial<Record<string, "signature" | "mac">> = {
  [CRYPTO_METHODS.verify]: "signature",
  [CRYPTO_METHODS.verifyMac]: "mac",
};

const keyRef = z.string().trim().min(1, "Enter a key.").describe("Key ID, ARN or alias.");
const aliasRef = z
  .string()
  .trim()
  .min(1, "Enter an alias.")
  .describe("Alias; alias/ is added when missing.");

const keyUrl = ({ consoleUrl }: ToolContext, id: string, tab?: string) =>
  consoleUrl(kmsRoutes.key(id, tab));

async function keyNamed({ services }: ToolContext, key: string) {
  const row = (await services.kms.getKey(key)) ?? (await services.kms.getKey(normalizeAlias(key)));
  if (!row) throw new Error(`Key ${key} not found.`);
  return { row, id: row.meta.KeyId ?? key };
}

const keyView = ({ meta, aliases }: KeyRow) =>
  withoutEmpty({
    key: meta.KeyId,
    aliases,
    state: meta.KeyState,
    spec: meta.KeySpec,
    usage: meta.KeyUsage,
    description: meta.Description,
    createdAt: meta.CreationDate,
    deletionDate: meta.DeletionDate,
  });

const keyNow = async (context: ToolContext, id: string) =>
  keyView((await keyNamed(context, id)).row);

const hasPublicKey = (meta: KeyMetadata) =>
  meta.KeySpec !== SYMMETRIC_SPEC && meta.KeyUsage !== KEY_USAGES.mac;

async function keyDetails({ services }: ToolContext, id: string, row: KeyRow) {
  const { meta } = row;
  const [policy, publicKey] = await Promise.all([
    services.kms.getKeyPolicy(id),
    hasPublicKey(meta) && meta.KeyState === KEY_STATES.enabled
      ? services.kms.getPublicKey(id)
      : undefined,
  ]);

  return withoutEmpty({
    ...keyView(row),
    arn: meta.Arn,
    manager: meta.KeyManager,
    encryptionAlgorithms: meta.EncryptionAlgorithms,
    signingAlgorithms: meta.SigningAlgorithms,
    macAlgorithms: meta.MacAlgorithms,
    policy: JSON.parse(policy),
    publicKey,
  });
}

/** Same default as the Try it tab: Floci doesn't pick one, and an RSA key without one fails. */
function algorithmOf<T extends string>(
  available: readonly T[] = [],
  chosen: string | undefined,
  fallback: T | undefined,
) {
  const algorithm = chosen === undefined ? fallback : available.find((item) => item === chosen);
  if (!algorithm)
    throw new Error(
      available.length
        ? `Use one of this key's algorithms: ${available.join(", ")}.`
        : "This key has no algorithm for this method: check its usage with method get.",
    );
  return algorithm;
}

const encryptionAlgorithmOf = (meta: KeyMetadata, chosen?: string) =>
  meta.KeySpec === SYMMETRIC_SPEC && chosen === undefined
    ? undefined
    : algorithmOf(
        meta.EncryptionAlgorithms,
        chosen,
        preferredRsaAlgorithm(meta.EncryptionAlgorithms ?? []),
      );

interface CryptoValues {
  input?: string;
  context?: Record<string, string>;
  algorithm?: string;
  signature?: string;
  mac?: string;
}

const contextRows = (context: Record<string, string> = {}) =>
  Object.entries(context).map(([key, value]) => ({ key, value }));

const INVALID_CIPHERTEXT_ERROR = "InvalidCiphertextException";
const INVALID_CIPHERTEXT_HINT = "Check the key and that context matches the one used to encrypt.";

function runCrypto(
  { services }: ToolContext,
  method: CryptoMethod,
  keyId: string,
  meta: KeyMetadata,
  values: CryptoValues,
) {
  const { kms } = services;
  const input = () => required(values.input, "input");
  const signingAlgorithm = () =>
    algorithmOf(meta.SigningAlgorithms, values.algorithm, meta.SigningAlgorithms?.[0]);
  const macAlgorithm = () =>
    algorithmOf(meta.MacAlgorithms, values.algorithm, meta.MacAlgorithms?.[0]);
  const encryption = () => ({
    keyId,
    input: input(),
    context: contextRows(values.context),
    algorithm: encryptionAlgorithmOf(meta, values.algorithm),
  });

  switch (method) {
    case CRYPTO_METHODS.encrypt:
      return kms.encrypt(encryption()).then((ciphertext) => ({ ciphertext }));
    case CRYPTO_METHODS.decrypt:
      return kms
        .decrypt(encryption())
        .then((plaintext) => ({ plaintext }))
        .catch((error) => withHint(error, INVALID_CIPHERTEXT_ERROR, INVALID_CIPHERTEXT_HINT));
    case CRYPTO_METHODS.generateDataKey:
      return kms.generateDataKey(keyId, contextRows(values.context));
    case CRYPTO_METHODS.sign:
      return kms
        .sign({ keyId, input: input(), algorithm: signingAlgorithm() })
        .then((signature) => ({ signature }));
    case CRYPTO_METHODS.verify:
      return kms
        .verify({
          keyId,
          input: input(),
          algorithm: signingAlgorithm(),
          signature: required(values.signature, "signature"),
        })
        .then((valid) => ({ valid }));
    case CRYPTO_METHODS.generateMac:
      return kms
        .generateMac({ keyId, input: input(), algorithm: macAlgorithm() })
        .then((mac) => ({ mac }));
    case CRYPTO_METHODS.verifyMac:
      return kms
        .verifyMac({
          keyId,
          input: input(),
          algorithm: macAlgorithm(),
          mac: required(values.mac, "mac"),
        })
        .then((valid) => ({ valid }));
  }
}

function checkCryptoInput(values: { method: string } & CryptoValues, context: z.RefinementCtx) {
  const inputIssue = INPUT_SCHEMA_OF_METHOD[values.method]?.safeParse(values.input ?? "").error
    ?.issues[0];
  if (inputIssue)
    context.addIssue({ code: "custom", path: ["input"], message: inputIssue.message });

  const proof = PROOF_OF_METHOD[values.method];
  if (proof && !values[proof]?.trim())
    context.addIssue({
      code: "custom",
      path: [proof],
      message: `Enter ${proof} for method "${values.method}".`,
    });
}

const readKey = defineTool({
  name: "kms_read_key",
  description:
    "Reads KMS keys and tries them out; nothing is saved. method list: keys with aliases and state (manager aws: the AWS managed keys), without the pendingDeletion ones Floci keeps forever; get: one key with its algorithms, policy and, for asymmetric keys, the public key (PEM). encrypt (input text, symmetric or RSA encryption key), decrypt (input base64), generate_data_key (AES-256, the plaintext key enters your context), sign / verify (signature base64), generate_mac / verify_mac (mac base64). context: encryption context, symmetric keys only; decrypt needs the same pairs as encrypt, or Floci fails with UnknownError.",
  inputSchema: z
    .strictObject({
      method: z.enum([LIST_METHOD, GET_METHOD, ...Object.values(CRYPTO_METHODS)]),
      key: keyRef.optional().describe("Key ID, ARN or alias. Required unless method is list."),
      manager: enumOfKeys(KEY_MANAGERS).default("customer").describe("list: customer or aws."),
      includePendingDeletion: z
        .boolean()
        .default(false)
        .describe("list: true also lists the keys scheduled for deletion."),
      input: z.string().optional().describe("Text to encrypt, sign or MAC; base64 to decrypt."),
      context: z.record(z.string(), z.string()).optional(),
      algorithm: z
        .string()
        .optional()
        .describe(
          "One of the key's algorithms (see get). Default: RSAES_OAEP_SHA_256 for RSA encryption, the key's first signing or MAC algorithm.",
        ),
      signature: z.string().optional().describe("verify: base64 from sign."),
      mac: z.string().optional().describe("verify_mac: base64 from generate_mac."),
      ...pageShape,
    })
    .superRefine(requiredUnlessList("key"))
    .superRefine(
      onlyWith("method", {
        includePendingDeletion: [LIST_METHOD],
        context: [CRYPTO_METHODS.encrypt, CRYPTO_METHODS.decrypt, CRYPTO_METHODS.generateDataKey],
        signature: [CRYPTO_METHODS.verify],
        mac: [CRYPTO_METHODS.verifyMac],
      }),
    )
    .superRefine(checkCryptoInput),
  annotations: READ_ONLY,
  handler: async (
    { method, key, manager, includePendingDeletion, limit, nextToken, ...values },
    context,
  ) => {
    if (method === LIST_METHOD) {
      const rows = await context.services.kms.listKeys(KEY_MANAGERS[manager]);
      const active = rows.filter(({ meta }) => meta.KeyState !== KEY_STATES.pendingDeletion);
      const pendingDeletion = rows.length - active.length;
      const { items, ...rest } = page(includePendingDeletion ? rows : active, limit, nextToken);
      const url = KEY_MANAGERS[manager] === KEY_MANAGERS.aws ? kmsRoutes.awsKeys : kmsRoutes.keys;

      return ok(
        { ...rest, items: items.map(keyView), ...(pendingDeletion && { pendingDeletion }) },
        context.consoleUrl(url),
      );
    }

    const { row, id } = await keyNamed(context, required(key, "key"));
    if (method === GET_METHOD) return ok(await keyDetails(context, id, row), keyUrl(context, id));

    return ok(
      await runCrypto(context, method, id, row.meta, values),
      keyUrl(context, id, KEY_TABS.tryIt),
    );
  },
});

const createFields = createKeySchema([]).shape;

const createKey = defineTool({
  name: "kms_create_key",
  description:
    "Creates a customer managed KMS key, with an optional alias. Send only type for the usual key: symmetric encrypts, asymmetric signs (RSA_2048), hmac makes MACs. If the alias fails, the key is still created and aliasError says why.",
  inputSchema: z.strictObject({
    type: createFields.type.default(CREATE_KEY_DEFAULTS.type),
    usage: createFields.usage
      .optional()
      .describe(
        `Asymmetric only: ${KEY_USAGES.sign} (default) or ${KEY_USAGES.encrypt}. Others follow the type.`,
      ),
    spec: createFields.spec
      .optional()
      .describe(
        `Default: the first of its list. Symmetric: ${KEY_SPECS.symmetric.join(", ")}. Asymmetric sign: ${KEY_SPECS.sign.join(", ")}. Asymmetric encrypt: ${KEY_SPECS.encrypt.join(", ")}. HMAC: ${KEY_SPECS.hmac.join(", ")}.`,
      ),
    alias: z.string().default("").describe("Optional alias; alias/ is added when missing."),
    description: z.string().default(""),
  }),
  annotations: CREATES,
  handler: async ({ type, usage, spec, alias, description }, context) => {
    const { kms } = context.services;
    const existing = aliasNames(await kms.listAliases());
    const keyUsage = usage ?? USAGE_OF_TYPE[type];
    const form = createKeySchema(existing).parse({
      type,
      usage: keyUsage,
      spec: spec ?? specsFor(type, keyUsage)[0],
      alias,
      description,
    });
    const { keyId, aliasError } = await kms.createKey(form);

    return ok(withoutEmpty({ key: keyId, alias: form.alias, aliasError }), keyUrl(context, keyId));
  },
});

const updateKey = defineTool({
  name: "kms_update_key",
  description: `Changes a customer managed key's description, or enables / disables it. Floci refuses a key pending deletion: cancel it with kms_cancel_key_deletion first. ${OTHER_SERVICES_NOTE}`,
  inputSchema: z
    .strictObject({
      key: keyRef,
      description: descriptionSchema.shape.description.optional(),
      enabled: z.boolean().optional(),
    })
    .refine(
      ({ description, enabled }) => description !== undefined || enabled !== undefined,
      "Send description or enabled.",
    ),
  annotations: UPDATES,
  handler: async ({ key, description, enabled }, context) => {
    const { kms } = context.services;
    const { id } = await keyNamed(context, key);
    if (description !== undefined) await kms.updateDescription({ keyId: id, description });
    if (enabled !== undefined)
      await kms.keyAction({
        keyId: id,
        action: enabled ? KEY_ACTIONS.enable : KEY_ACTIONS.disable,
      });

    return ok(await keyNow(context, id), keyUrl(context, id));
  },
});

const putAlias = defineTool({
  name: "kms_put_alias",
  description:
    "Creates an alias for a customer managed key (created: true). An alias that points to another key is refused: send replace: true to point it to this key (created: false).",
  inputSchema: z.strictObject({
    alias: aliasRef,
    key: keyRef,
    replace: z.boolean().default(false),
  }),
  annotations: UPDATES,
  handler: async ({ alias, key, replace }, context) => {
    const { row, id } = await keyNamed(context, key);
    const { name } = parseForm(aliasSchema(row.aliases), { name: alias }, { name: "alias" });
    await context.services.kms.saveAlias({ name, keyId: id, replace });

    return ok({ alias: name, key: id, created: !replace }, keyUrl(context, id, KEY_TABS.aliases));
  },
});

const cancelKeyDeletion = defineTool({
  name: "kms_cancel_key_deletion",
  description: `Cancels the scheduled deletion of a key. ${CANCEL_DELETION_NOTE}`,
  inputSchema: z.strictObject({ key: keyRef }),
  annotations: UPDATES,
  handler: async ({ key }, context) => {
    const { id } = await keyNamed(context, key);
    await context.services.kms.keyAction({ keyId: id, action: KEY_ACTIONS.cancelDeletion });

    return ok(await keyNow(context, id), keyUrl(context, id));
  },
});

const deleteAlias = defineTool({
  name: "kms_delete_alias",
  description: "Deletes aliases. Their keys stay.",
  inputSchema: z.strictObject({ aliases: z.array(aliasRef).min(1) }),
  annotations: DESTROYS,
  handler: async ({ aliases }, context) =>
    bulkResult(
      await runEach(
        aliases.map(normalizeAlias),
        (name) => name,
        (name) => context.services.kms.deleteAlias(name),
      ),
      context.consoleUrl(kmsRoutes.keys),
    ),
});

const deleteKey = defineTool({
  name: "kms_delete_key",
  description: `Schedules customer managed keys for deletion after days (${PENDING_WINDOW_DAYS.min}–${PENDING_WINDOW_DAYS.max}); until then kms_cancel_key_deletion brings a key back. ${OTHER_SERVICES_NOTE}`,
  inputSchema: z.strictObject({
    keys: z.array(keyRef).min(1),
    days: scheduleDeletionSchema.shape.days.default(PENDING_WINDOW_DAYS.default),
  }),
  annotations: DESTROYS,
  handler: async ({ keys, days }, context) =>
    bulkResult(
      await runEach(
        keys,
        (key) => key,
        async (key) =>
          context.services.kms.keyAction({
            keyId: (await keyNamed(context, key)).id,
            action: KEY_ACTIONS.scheduleDeletion,
            days,
          }),
      ),
      context.consoleUrl(kmsRoutes.keys),
    ),
});

export const KMS_TOOLS: ToolGroup = {
  id: KMS_SERVICE_ID,
  tools: [readKey, createKey, updateKey, putAlias, cancelKeyDeletion, deleteAlias, deleteKey],
};
