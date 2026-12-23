import { describe, expect, it } from "vitest";
import {
  ALIAS_PREFIX,
  AWS_ALIAS_PREFIX,
  CRYPTO_INPUT_MAX_BYTES,
  KEY_SPECS,
  KEY_USAGES,
  PENDING_WINDOW_DAYS,
  SYMMETRIC_SPEC,
} from "#services/kms/constants.ts";
import { descriptionSchema } from "#shared/validation/schemas.ts";
import {
  aliasSchema,
  ciphertextSchema,
  createKeySchema,
  KEY_PENDING,
  kmsKeyArnSchema,
  kmsKeyIdSchema,
  scheduleDeletionSchema,
  specsFor,
  tryItInputSchema,
} from "#services/kms/schemas.ts";

const firstIssue = (result: {
  success: boolean;
  error?: { issues: { message: string; path: PropertyKey[] }[] };
}) => result.error?.issues[0];
const firstMessage = (result: Parameters<typeof firstIssue>[0]) => firstIssue(result)?.message;

const KEY_ARN = "arn:aws:kms:ap-southeast-1:000000000000:key/k1";
const KEY_ID = "1234abcd-12ab-34cd-56ef-1234567890ab";
const AWS_ALIAS_ERROR = `Can't start with ${AWS_ALIAS_PREFIX}: AWS reserves it.`;
const ALIAS_EXISTS = "This alias already exists.";

describe("specsFor", () => {
  it("picks the specs of the key type, and of the usage for asymmetric keys", () => {
    expect(specsFor("symmetric", KEY_USAGES.encrypt)).toBe(KEY_SPECS.symmetric);
    expect(specsFor("hmac", KEY_USAGES.mac)).toBe(KEY_SPECS.hmac);
    expect(specsFor("asymmetric", KEY_USAGES.sign)).toBe(KEY_SPECS.sign);
    expect(specsFor("asymmetric", KEY_USAGES.encrypt)).toBe(KEY_SPECS.encrypt);
  });
});

describe("createKeySchema", () => {
  const symmetric = {
    type: "symmetric",
    usage: KEY_USAGES.encrypt,
    spec: SYMMETRIC_SPEC,
    alias: "",
    description: "",
  } as const;
  const parse = (values: Record<string, unknown>, existing: readonly string[] = []) =>
    createKeySchema(existing).safeParse({ ...symmetric, ...values });

  it("keeps a prefixed alias, leaves a blank alias empty and trims the description", () => {
    expect(parse({ alias: ` ${ALIAS_PREFIX}orders ` }).data?.alias).toBe(`${ALIAS_PREFIX}orders`);
    expect(parse({ alias: "  " }).data?.alias).toBe("");
    expect(parse({ description: " Orders key " }).data?.description).toBe("Orders key");
  });

  it("rejects an alias under alias/aws/", () => {
    expect(firstMessage(parse({ alias: "aws/orders" }))).toBe(AWS_ALIAS_ERROR);
  });

  it("rejects an alias another key already has", () => {
    expect(firstMessage(parse({ alias: "orders" }, [`${ALIAS_PREFIX}orders`]))).toBe(ALIAS_EXISTS);
    expect(parse({ alias: "billing" }, [`${ALIAS_PREFIX}orders`]).success).toBe(true);
  });

  it("accepts sign specs for signing keys and RSA only for encryption keys", () => {
    const asymmetric = { type: "asymmetric", usage: KEY_USAGES.sign, spec: "ECC_NIST_P256" };
    expect(parse(asymmetric).success).toBe(true);
    expect(parse({ ...asymmetric, usage: KEY_USAGES.encrypt, spec: "RSA_4096" }).success).toBe(
      true,
    );
    expect(firstIssue(parse({ ...asymmetric, usage: KEY_USAGES.encrypt }))).toMatchObject({
      path: ["spec"],
      message: "Choose a key spec.",
    });
  });

  it("asks for a key spec that fits a symmetric key", () => {
    expect(firstIssue(parse({ spec: "HMAC_256" }))).toMatchObject({
      path: ["spec"],
      message: "Choose a key spec.",
    });
  });
});

describe("aliasSchema", () => {
  const parse = (name: string, existing: readonly string[] = []) =>
    aliasSchema(existing).safeParse({ name });

  it("adds the alias/ prefix", () => {
    expect(parse(" orders ").data?.name).toBe(`${ALIAS_PREFIX}orders`);
  });

  it("asks for a name when blank", () => {
    expect(firstMessage(parse(""))).toBe("Enter an alias name.");
    expect(firstMessage(parse("  "))).toBe("Enter an alias name.");
  });

  it("rejects an alias under alias/aws/", () => {
    expect(firstMessage(parse(`${AWS_ALIAS_PREFIX}sqs`))).toBe(AWS_ALIAS_ERROR);
  });

  it("rejects an alias that already exists", () => {
    expect(firstMessage(parse("orders", [`${ALIAS_PREFIX}orders`]))).toBe(ALIAS_EXISTS);
  });
});

describe("scheduleDeletionSchema", () => {
  const parse = (days: unknown) => scheduleDeletionSchema.safeParse({ days });

  it("accepts the window bounds, typed as text too", () => {
    expect(parse(PENDING_WINDOW_DAYS.min).data?.days).toBe(PENDING_WINDOW_DAYS.min);
    expect(parse(String(PENDING_WINDOW_DAYS.max)).data?.days).toBe(PENDING_WINDOW_DAYS.max);
  });

  it("rejects days outside the window", () => {
    expect(firstMessage(parse(PENDING_WINDOW_DAYS.min - 1))).toBe(
      `Must be at least ${PENDING_WINDOW_DAYS.min} days.`,
    );
    expect(firstMessage(parse(PENDING_WINDOW_DAYS.max + 1))).toBe(
      `Must be at most ${PENDING_WINDOW_DAYS.max} days.`,
    );
  });

  it("rejects a fraction of a day", () => {
    expect(firstIssue(parse(7.5))?.path).toEqual(["days"]);
  });
});

describe("tryItInputSchema", () => {
  it("asks for a value when empty", () => {
    expect(firstMessage(tryItInputSchema.safeParse(""))).toBe("Enter a value.");
  });

  it("accepts up to the byte limit and rejects one byte more", () => {
    expect(tryItInputSchema.safeParse("a".repeat(CRYPTO_INPUT_MAX_BYTES)).success).toBe(true);
    expect(firstMessage(tryItInputSchema.safeParse("a".repeat(CRYPTO_INPUT_MAX_BYTES + 1)))).toBe(
      `Must be at most ${CRYPTO_INPUT_MAX_BYTES} bytes.`,
    );
  });
});

describe("ciphertextSchema", () => {
  it("trims pasted ciphertext and asks for a value when blank", () => {
    expect(ciphertextSchema.parse(" QUJD\n")).toBe("QUJD");
    expect(firstMessage(ciphertextSchema.safeParse(" \n"))).toBe("Enter a value.");
  });
});

describe("descriptionSchema", () => {
  it("trims the description", () => {
    expect(descriptionSchema.parse({ description: " Orders " }).description).toBe("Orders");
  });
});

describe("kmsKeyArnSchema", () => {
  it("trims a key ARN and treats blank as the default key", () => {
    expect(kmsKeyArnSchema.parse(` ${KEY_ARN} `)).toBe(KEY_ARN);
    expect(kmsKeyArnSchema.parse("  ")).toBe("");
  });

  it("rejects a key ID or alias", () => {
    expect(firstMessage(kmsKeyArnSchema.safeParse(KEY_ID))).toBe("Enter a KMS key ARN.");
  });
});

describe("kmsKeyIdSchema", () => {
  it("accepts a key ID in any case and trims it", () => {
    expect(kmsKeyIdSchema.parse(` ${KEY_ID.toUpperCase()} `)).toBe(KEY_ID.toUpperCase());
    expect(kmsKeyIdSchema.parse("  ")).toBe("");
  });

  it("rejects anything that isn't a key ID, ARN or alias", () => {
    for (const value of ["orders", KEY_PENDING, `${KEY_ID}0`, `x${KEY_ID}`])
      expect(firstMessage(kmsKeyIdSchema.safeParse(value)), value).toBe(
        "Enter a KMS key ID, ARN or alias.",
      );
  });
});
