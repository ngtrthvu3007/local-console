import type { KeyMetadata } from "@aws-sdk/client-kms";
import { describe, expect, it } from "vitest";
import { CANCEL_DELETION_NOTE, OTHER_SERVICES_NOTE, type KeyRow } from "@localconsole/core/kms";
import { staticFlociNoteText } from "@localconsole/core/shared";
import { DEFAULT_GROUPS } from "../../src/mcp/constants.ts";
import { KMS_TOOLS } from "../../src/mcp/tools/kms.ts";
import { toolKit } from "./toolKit.ts";

const { tool, namesWith, messagesOf, run: kitRun } = toolKit(KMS_TOOLS);

const SYMMETRIC: KeyMetadata = {
  KeyId: "k-sym",
  Arn: "arn:aws:kms:us-east-1:000000000000:key/k-sym",
  KeyState: "Enabled",
  KeySpec: "SYMMETRIC_DEFAULT",
  KeyUsage: "ENCRYPT_DECRYPT",
  KeyManager: "CUSTOMER",
  EncryptionAlgorithms: ["SYMMETRIC_DEFAULT"],
  CreationDate: new Date("2026-12-12T00:00:00Z"),
};
const RSA_SIGN: KeyMetadata = {
  KeyId: "k-sign",
  KeyState: "Enabled",
  KeySpec: "RSA_2048",
  KeyUsage: "SIGN_VERIFY",
  KeyManager: "CUSTOMER",
  SigningAlgorithms: ["RSASSA_PKCS1_V1_5_SHA_256", "RSASSA_PSS_SHA_256"],
};
const RSA_ENCRYPT: KeyMetadata = {
  KeyId: "k-rsa",
  KeyState: "Enabled",
  KeySpec: "RSA_2048",
  KeyUsage: "ENCRYPT_DECRYPT",
  KeyManager: "CUSTOMER",
  EncryptionAlgorithms: ["RSAES_OAEP_SHA_1", "RSAES_OAEP_SHA_256"],
};
const HMAC: KeyMetadata = {
  KeyId: "k-mac",
  KeyState: "Enabled",
  KeySpec: "HMAC_256",
  KeyUsage: "GENERATE_VERIFY_MAC",
  KeyManager: "CUSTOMER",
  MacAlgorithms: ["HMAC_SHA_256"],
};

const ROWS: KeyRow[] = [
  { meta: SYMMETRIC, aliases: ["alias/app"] },
  { meta: RSA_SIGN, aliases: [] },
  { meta: RSA_ENCRYPT, aliases: [] },
  { meta: HMAC, aliases: [] },
];

function fakeKms(sent: [string, unknown][] = [], allAliases: string[] = ["alias/app"]) {
  const record =
    <T>(name: string, result: T) =>
    async (input?: unknown) => {
      sent.push([name, input]);
      return result;
    };

  return {
    listKeys: record("listKeys", ROWS),
    getKey: async (key: string) =>
      ROWS.find(({ meta, aliases }) => meta.KeyId === key || aliases.includes(key)) ?? null,
    listAliases: async () => allAliases.map((AliasName) => ({ AliasName })),
    getKeyPolicy: async () => '{\n  "Version": "2012-10-17"\n}',
    getPublicKey: record("getPublicKey", "-----BEGIN PUBLIC KEY-----"),
    encrypt: record("encrypt", "Y2lwaGVy"),
    decrypt: record("decrypt", "hello"),
    generateDataKey: record("generateDataKey", { plaintext: "cA==", ciphertext: "Yw==" }),
    sign: record("sign", "c2ln"),
    verify: record("verify", false),
    generateMac: record("generateMac", "bWFj"),
    verifyMac: record("verifyMac", true),
    createKey: record("createKey", { keyId: "k-new" }),
    updateDescription: record("updateDescription", {}),
    keyAction: record("keyAction", {}),
    saveAlias: record("saveAlias", {}),
    deleteAlias: async (name: string) => {
      sent.push(["deleteAlias", name]);
      if (name === "alias/nope") throw new Error("Alias alias/nope is not found.");
    },
  };
}

const run = (name: string, input: unknown, kms: object = fakeKms()) => kitRun(name, input, { kms });

const sentTo = (sent: [string, unknown][], name: string) =>
  sent.filter(([called]) => called === name).map(([, input]) => input);

describe("KMS tools", () => {
  it("has the 7 tools of the spec, not on by default", () => {
    expect(KMS_TOOLS.tools.map((item) => item.name)).toEqual([
      "kms_read_key",
      "kms_create_key",
      "kms_update_key",
      "kms_put_alias",
      "kms_cancel_key_deletion",
      "kms_delete_alias",
      "kms_delete_key",
    ]);
    expect(DEFAULT_GROUPS).not.toContain(KMS_TOOLS.id);
  });

  it("marks the read and destructive tools", () => {
    expect(namesWith("readOnlyHint")).toEqual(["kms_read_key"]);
    expect(namesWith("destructiveHint")).toEqual(["kms_delete_alias", "kms_delete_key"]);
  });

  it("lists customer keys by default, AWS managed keys on request", async () => {
    const sent: [string, unknown][] = [];
    const result = await run("kms_read_key", { method: "list" }, fakeKms(sent));
    expect(result.structuredContent?.items[0]).toEqual({
      key: "k-sym",
      aliases: ["alias/app"],
      state: "Enabled",
      spec: "SYMMETRIC_DEFAULT",
      usage: "ENCRYPT_DECRYPT",
      createdAt: "2026-12-12T00:00:00.000Z",
    });
    expect(result.structuredContent?.consoleUrl).toBe("/kms/keys");

    const aws = await run("kms_read_key", { method: "list", manager: "aws" }, fakeKms(sent));
    expect(sentTo(sent, "listKeys")).toEqual(["CUSTOMER", "AWS"]);
    expect(aws.structuredContent?.consoleUrl).toBe("/kms/aws-keys");
  });

  it("leaves keys pending deletion out of the list and counts them", async () => {
    const pending = {
      meta: { ...HMAC, KeyId: "k-gone", KeyState: "PendingDeletion" },
      aliases: [],
    };
    const kms = { ...fakeKms(), listKeys: async () => [...ROWS, pending, pending] };
    const keysOf = (items: { key: string }[]) => items.map(({ key }) => key);

    const { structuredContent: active } = await run("kms_read_key", { method: "list" }, kms);
    expect(keysOf(active?.items)).not.toContain("k-gone");
    expect(active?.pendingDeletion).toBe(2);

    const all = { method: "list", includePendingDeletion: true };
    const { structuredContent: everyKey } = await run("kms_read_key", all, kms);
    expect(keysOf(everyKey?.items).filter((key) => key === "k-gone")).toHaveLength(2);
  });

  it("finds a key by an alias sent without alias/", async () => {
    const result = await run("kms_read_key", { method: "get", key: "app" });
    expect(result.structuredContent).toMatchObject({ aliases: ["alias/app"] });
  });

  it("gets a key by alias with its policy as an object, the public key only when asymmetric", async () => {
    const sent: [string, unknown][] = [];
    const symmetric = await run("kms_read_key", { method: "get", key: "alias/app" }, fakeKms(sent));
    expect(symmetric.structuredContent).toMatchObject({
      key: "k-sym",
      arn: SYMMETRIC.Arn,
      manager: "CUSTOMER",
      policy: { Version: "2012-10-17" },
    });
    expect(symmetric.structuredContent?.publicKey).toBeUndefined();

    const signing = await run("kms_read_key", { method: "get", key: "k-sign" }, fakeKms(sent));
    expect(signing.structuredContent?.publicKey).toContain("BEGIN PUBLIC KEY");
    expect(sentTo(sent, "getPublicKey")).toEqual(["k-sign"]);
  });

  it("reads a key pending deletion without asking KMS for its public key", async () => {
    const pending = { meta: { ...RSA_ENCRYPT, KeyState: "PendingDeletion" }, aliases: [] };
    const refused = Object.assign(new Error("Key is pending deletion."), {
      name: "KMSInvalidStateException",
    });
    const kms = {
      ...fakeKms(),
      getKey: async () => pending,
      getPublicKey: async () => Promise.reject(refused),
    };

    const result = await run("kms_read_key", { method: "get", key: "k-rsa" }, kms);
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ key: "k-rsa", state: "PendingDeletion" });
    expect(result.structuredContent?.publicKey).toBeUndefined();
  });

  it("says when a key doesn't exist", async () => {
    const result = await run("kms_read_key", { method: "get", key: "nope" });
    expect(result.isError).toBe(true);
    expect(result.content[0]?.text).toBe("Key nope not found.");
  });

  it("checks the fields each method needs", () => {
    expect(messagesOf("kms_read_key", { method: "get" })).toEqual(['Enter key for method "get".']);
    expect(messagesOf("kms_read_key", { method: "encrypt", key: "k" })).toEqual(["Enter a value."]);
    expect(
      messagesOf("kms_read_key", { method: "encrypt", key: "k", input: "é".repeat(2049) }),
    ).toEqual(["Must be at most 4096 bytes."]);
    expect(messagesOf("kms_read_key", { method: "verify", key: "k", input: "m" })).toEqual([
      'Enter signature for method "verify".',
    ]);
    expect(messagesOf("kms_read_key", { method: "generate_data_key", key: "k" })).toBeUndefined();
  });

  it("encrypts with the context as rows and the key's default algorithm", async () => {
    const sent: [string, unknown][] = [];
    const symmetric = await run(
      "kms_read_key",
      { method: "encrypt", key: "k-sym", input: "hi", context: { env: "dev" } },
      fakeKms(sent),
    );
    expect(symmetric.structuredContent).toMatchObject({
      ciphertext: "Y2lwaGVy",
      consoleUrl: "/kms/keys/detail?key=k-sym&tab=try-it",
    });
    await run(
      "kms_read_key",
      { method: "decrypt", key: "k-rsa", input: "Y2lwaGVy" },
      fakeKms(sent),
    );

    expect(sentTo(sent, "encrypt")).toEqual([
      {
        keyId: "k-sym",
        input: "hi",
        context: [{ key: "env", value: "dev" }],
        algorithm: undefined,
      },
    ]);
    expect(sentTo(sent, "decrypt")).toEqual([
      { keyId: "k-rsa", input: "Y2lwaGVy", context: [], algorithm: "RSAES_OAEP_SHA_256" },
    ]);
  });

  it("says how to fix a ciphertext KMS refuses", async () => {
    const invalid = Object.assign(new Error("UnknownError"), {
      name: "InvalidCiphertextException",
    });
    const result = await run(
      "kms_read_key",
      { method: "decrypt", key: "k-sym", input: "Y2lwaGVy" },
      { ...fakeKms(), decrypt: async () => Promise.reject(invalid) },
    );

    expect(result.content[0].text).toBe(
      "InvalidCiphertextException: UnknownError. Check the key and that context matches the one used to encrypt.",
    );
  });

  it("signs and verifies with the first algorithm unless one is sent", async () => {
    const sent: [string, unknown][] = [];
    const signed = await run(
      "kms_read_key",
      { method: "sign", key: "k-sign", input: "m" },
      fakeKms(sent),
    );
    expect(signed.structuredContent?.signature).toBe("c2ln");
    const verified = await run(
      "kms_read_key",
      {
        method: "verify",
        key: "k-sign",
        input: "m",
        signature: "c2ln",
        algorithm: "RSASSA_PSS_SHA_256",
      },
      fakeKms(sent),
    );
    expect(verified.structuredContent?.valid).toBe(false);
    expect(sentTo(sent, "sign")).toEqual([
      { keyId: "k-sign", input: "m", algorithm: "RSASSA_PKCS1_V1_5_SHA_256" },
    ]);
    expect(sentTo(sent, "verify")).toEqual([
      { keyId: "k-sign", input: "m", algorithm: "RSASSA_PSS_SHA_256", signature: "c2ln" },
    ]);
  });

  it("refuses an algorithm the key doesn't have, before calling Floci", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "kms_read_key",
      { method: "generate_mac", key: "k-mac", input: "m", algorithm: "HMAC_SHA_512" },
      fakeKms(sent),
    );
    expect(result.isError).toBe(true);
    expect(result.content[0]?.text).toBe("Use one of this key's algorithms: HMAC_SHA_256.");
    expect(sentTo(sent, "generateMac")).toEqual([]);
  });

  it("generates and verifies a MAC, and a data key", async () => {
    const mac = await run("kms_read_key", { method: "generate_mac", key: "k-mac", input: "m" });
    expect(mac.structuredContent?.mac).toBe("bWFj");
    const valid = await run("kms_read_key", {
      method: "verify_mac",
      key: "k-mac",
      input: "m",
      mac: "bWFj",
    });
    expect(valid.structuredContent?.valid).toBe(true);
    const dataKey = await run("kms_read_key", { method: "generate_data_key", key: "k-sym" });
    expect(dataKey.structuredContent).toMatchObject({ plaintext: "cA==", ciphertext: "Yw==" });
  });

  it("creates a key from its type alone, like the form", async () => {
    const sent: [string, unknown][] = [];
    const result = await run("kms_create_key", { type: "hmac", alias: "signer" }, fakeKms(sent));
    expect(sentTo(sent, "createKey")).toEqual([
      {
        type: "hmac",
        usage: "GENERATE_VERIFY_MAC",
        spec: "HMAC_224",
        alias: "alias/signer",
        description: "",
      },
    ]);
    expect(result.structuredContent).toMatchObject({ key: "k-new", alias: "alias/signer" });

    await run("kms_create_key", { type: "asymmetric", usage: "ENCRYPT_DECRYPT" }, fakeKms(sent));
    expect(sentTo(sent, "createKey")[1]).toMatchObject({ spec: "RSA_2048" });
  });

  it("refuses a spec of another type and an alias in use", async () => {
    const spec = await run("kms_create_key", { type: "hmac", spec: "RSA_2048" });
    expect(spec.content[0]?.text).toContain("spec: Send a valid value for spec.");
    const alias = await run("kms_create_key", { alias: "app" });
    expect(alias.content[0]?.text).toContain("This alias already exists.");
  });

  it("updates the description and the enabled state", async () => {
    const sent: [string, unknown][] = [];
    expect(messagesOf("kms_update_key", { key: "k-sym" })).toEqual([
      "Send description or enabled.",
    ]);
    const result = await run(
      "kms_update_key",
      { key: "alias/app", description: "orders", enabled: false },
      fakeKms(sent),
    );
    expect(sentTo(sent, "updateDescription")).toEqual([{ keyId: "k-sym", description: "orders" }]);
    expect(sentTo(sent, "keyAction")).toEqual([{ keyId: "k-sym", action: "disable" }]);
    expect(result.structuredContent?.key).toBe("k-sym");
    expect(tool("kms_update_key").description).toContain(OTHER_SERVICES_NOTE);
  });

  it("creates an alias, or points it to this key with replace", async () => {
    const sent: [string, unknown][] = [];
    const created = await run("kms_put_alias", { alias: "orders", key: "k-sign" }, fakeKms(sent));
    expect(created.structuredContent).toMatchObject({
      alias: "alias/orders",
      key: "k-sign",
      created: true,
      consoleUrl: "/kms/keys/detail?key=k-sign&tab=aliases",
    });
    const moved = await run(
      "kms_put_alias",
      { alias: "alias/app", key: "k-sign", replace: true },
      fakeKms(sent),
    );
    expect(moved.structuredContent?.created).toBe(false);
    expect(sentTo(sent, "saveAlias")).toEqual([
      { name: "alias/orders", keyId: "k-sign", replace: false },
      { name: "alias/app", keyId: "k-sign", replace: true },
    ]);
  });

  it("refuses an alias that already points to this key, even sent by alias", async () => {
    const sent: [string, unknown][] = [];
    const result = await run("kms_put_alias", { alias: "app", key: "alias/app" }, fakeKms(sent));
    expect(result.content[0]?.text).toContain("This alias already exists.");
    expect(sentTo(sent, "saveAlias")).toEqual([]);
  });

  it("cancels a deletion and says which Floci enables the key", async () => {
    const sent: [string, unknown][] = [];
    await run("kms_cancel_key_deletion", { key: "alias/app" }, fakeKms(sent));
    expect(sentTo(sent, "keyAction")).toEqual([{ keyId: "k-sym", action: "cancelDeletion" }]);
    expect(tool("kms_cancel_key_deletion").description).toContain(
      staticFlociNoteText(CANCEL_DELETION_NOTE),
    );
  });

  it("schedules deletion within 7–30 days and reports keys that fail", async () => {
    expect(messagesOf("kms_delete_key", { keys: ["k-sym"], days: 6 })).toEqual([
      "Must be at least 7 days.",
    ]);
    const sent: [string, unknown][] = [];
    const result = await run(
      "kms_delete_key",
      { keys: ["alias/app", "nope"], days: 7 },
      fakeKms(sent),
    );
    expect(sentTo(sent, "keyAction")).toEqual([
      { keyId: "k-sym", action: "scheduleDeletion", days: 7 },
    ]);
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      count: 1,
      failures: ["nope: Key nope not found."],
    });
    expect(tool("kms_delete_key").description).toContain(OTHER_SERVICES_NOTE);
  });

  it("deletes aliases, adding alias/ when missing", async () => {
    const sent: [string, unknown][] = [];
    const result = await run("kms_delete_alias", { aliases: ["app", "alias/nope"] }, fakeKms(sent));
    expect(sentTo(sent, "deleteAlias")).toEqual(["alias/app", "alias/nope"]);
    expect(result.structuredContent).toMatchObject({ count: 1 });
  });
});
