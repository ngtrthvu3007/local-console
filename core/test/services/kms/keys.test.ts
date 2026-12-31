import { describe, expect, it } from "vitest";
import { NOT_AVAILABLE } from "#shared/constants.ts";
import {
  ALIAS_PREFIX,
  CANCEL_DELETION_NOTE,
  KEY_STATES,
  KEY_USAGE_LABELS,
  KEY_USAGES,
  KMS_NOT_FOUND_ERROR,
  STAYS_DISABLED_NOTE,
  SYMMETRIC_SPEC,
} from "#services/kms/constants.ts";
import {
  ACTION_ALLOWED,
  KEY_ACTIONS,
  aliasesOf,
  cancelDeletionText,
  contextOf,
  defaultKeyLabel,
  derToPem,
  isKeyMissing,
  keyLabel,
  keyOptions,
  keyTypeLabel,
  keyUsageLabel,
  normalizeAlias,
} from "#services/kms/keys.ts";

const ARN_BASE = "arn:aws:kms:ap-southeast-1:000000000000";
const keyArn = (id: string) => `${ARN_BASE}:key/${id}`;
const PEM_HEADER = "-----BEGIN PUBLIC KEY-----";
const PEM_FOOTER = "-----END PUBLIC KEY-----";

describe("keyLabel", () => {
  it("falls back to the whole value when an alias ARN has no alias name", () => {
    expect(keyLabel(`${ARN_BASE}:alias/`)).toBe(`${ARN_BASE}:alias/`);
  });

  it("keeps a plain key ID as is", () => {
    expect(keyLabel("1234")).toBe("1234");
  });
});

describe("aliasesOf", () => {
  it("lists every named alias of the key, skipping other keys and unnamed entries", () => {
    expect(
      aliasesOf(
        [
          { AliasName: "alias/orders", TargetKeyId: "k1" },
          { AliasName: "alias/billing", TargetKeyId: "k2" },
          { TargetKeyId: "k1" },
          { AliasName: "alias/orders-v2", TargetKeyId: "k1" },
        ],
        "k1",
      ),
    ).toEqual(["alias/orders", "alias/orders-v2"]);
  });

  it("returns nothing for a key without aliases", () => {
    expect(aliasesOf([{ AliasName: "alias/orders", TargetKeyId: "k1" }], "k2")).toEqual([]);
  });
});

describe("normalizeAlias", () => {
  it("adds the alias/ prefix when missing", () => {
    expect(normalizeAlias("orders")).toBe(`${ALIAS_PREFIX}orders`);
  });

  it("keeps a prefixed name and trims spaces", () => {
    expect(normalizeAlias(`  ${ALIAS_PREFIX}orders `)).toBe(`${ALIAS_PREFIX}orders`);
  });
});

describe("keyTypeLabel", () => {
  it("labels a symmetric key, shows other specs as is and a missing spec as not available", () => {
    expect(keyTypeLabel({ KeySpec: SYMMETRIC_SPEC })).toBe("Symmetric");
    expect(keyTypeLabel({ KeySpec: "RSA_2048" })).toBe("RSA_2048");
    expect(keyTypeLabel({})).toBe(NOT_AVAILABLE);
  });
});

describe("keyUsageLabel", () => {
  it("labels every known usage", () => {
    for (const usage of Object.values(KEY_USAGES))
      expect(keyUsageLabel(usage)).toBe(KEY_USAGE_LABELS[usage]);
  });

  it("shows not available for a missing, empty or unknown usage", () => {
    expect(keyUsageLabel()).toBe(NOT_AVAILABLE);
    expect(keyUsageLabel("")).toBe(NOT_AVAILABLE);
    expect(keyUsageLabel("KEY_AGREEMENT")).toBe(NOT_AVAILABLE);
  });
});

describe("derToPem", () => {
  it("wraps the base64 at 64 characters per line", () => {
    const der = "A".repeat(64) + "B".repeat(64) + "C";
    expect(derToPem(der)).toBe(
      [PEM_HEADER, "A".repeat(64), "B".repeat(64), "C", PEM_FOOTER].join("\n"),
    );
  });

  it("keeps only the header and footer for an empty key", () => {
    expect(derToPem("")).toBe([PEM_HEADER, PEM_FOOTER].join("\n"));
  });
});

describe("ACTION_ALLOWED", () => {
  const { enabled, disabled, pendingDeletion } = KEY_STATES;

  it.each([
    [KEY_ACTIONS.enable, disabled, true],
    [KEY_ACTIONS.enable, enabled, false],
    [KEY_ACTIONS.enable, pendingDeletion, false],
    [KEY_ACTIONS.disable, enabled, true],
    [KEY_ACTIONS.disable, disabled, false],
    [KEY_ACTIONS.disable, pendingDeletion, false],
    [KEY_ACTIONS.scheduleDeletion, enabled, true],
    [KEY_ACTIONS.scheduleDeletion, disabled, true],
    [KEY_ACTIONS.scheduleDeletion, pendingDeletion, false],
    [KEY_ACTIONS.cancelDeletion, pendingDeletion, true],
    [KEY_ACTIONS.cancelDeletion, enabled, false],
    [KEY_ACTIONS.cancelDeletion, disabled, false],
  ])("%s on a %s key: %s", (action, state, allowed) => {
    expect(ACTION_ALLOWED[action](state)).toBe(allowed);
  });
});

describe("isKeyMissing", () => {
  it("is false for errors without a name", () => {
    expect(isKeyMissing(undefined)).toBe(false);
    expect(isKeyMissing(null)).toBe(false);
    expect(isKeyMissing(new Error(KMS_NOT_FOUND_ERROR))).toBe(false);
  });

  it("is true for any error named NotFoundException", () => {
    const error = new Error("Key not found");
    error.name = KMS_NOT_FOUND_ERROR;
    expect(isKeyMissing(error)).toBe(true);
  });
});

describe("keyOptions", () => {
  it("skips keys without an ID or ARN", () => {
    expect(keyOptions([{ KeyId: "k1" }, { KeyArn: keyArn("k2") }], [])).toEqual([]);
  });

  it("describes an aliased key by its ID and an unaliased one by nothing", () => {
    expect(
      keyOptions(
        [
          { KeyId: "k1", KeyArn: keyArn("k1") },
          { KeyId: "k2", KeyArn: keyArn("k2") },
        ],
        [{ AliasName: "alias/orders", TargetKeyId: "k1" }],
      ),
    ).toEqual([
      { value: keyArn("k1"), label: "alias/orders", description: "k1" },
      { value: keyArn("k2"), label: "k2", description: undefined },
    ]);
  });

  it("keeps a key when an AWS managed alias names no target", () => {
    expect(
      keyOptions([{ KeyId: "k1", KeyArn: keyArn("k1") }], [{ AliasName: "alias/aws/sqs" }]).map(
        ({ value }) => value,
      ),
    ).toEqual([keyArn("k1")]);
  });

  it("labels a key with several aliases by the first", () => {
    const [option] = keyOptions(
      [{ KeyId: "k1", KeyArn: keyArn("k1") }],
      [
        { AliasName: "alias/orders", TargetKeyId: "k1" },
        { AliasName: "alias/orders-v2", TargetKeyId: "k1" },
      ],
    );
    expect(option?.label).toBe("alias/orders");
  });
});

describe("contextOf", () => {
  it("trims keys but keeps values as typed", () => {
    expect(contextOf([{ key: " app ", value: " orders " }])).toEqual({ app: " orders " });
  });

  it("is undefined when every key is blank", () => {
    expect(contextOf([{ key: "  ", value: "x" }])).toBeUndefined();
  });
});

describe("defaultKeyLabel", () => {
  it("names the AWS managed key of a service", () => {
    expect(defaultKeyLabel("sqs")).toBe("aws/sqs (default)");
  });
});

describe("cancelDeletionText", () => {
  it("follows the running Floci", () => {
    expect(cancelDeletionText("2.7.0")).toBe(CANCEL_DELETION_NOTE.text);
    expect(cancelDeletionText("2.8.0")).toBe(STAYS_DISABLED_NOTE);
  });

  it("names the version while the running one is unknown", () => {
    expect(cancelDeletionText(undefined)).toContain(`before ${CANCEL_DELETION_NOTE.fixedIn}`);
  });
});
