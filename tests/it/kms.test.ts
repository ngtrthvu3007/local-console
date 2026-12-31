import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  CancelKeyDeletionCommand,
  CreateAliasCommand,
  CreateKeyCommand,
  DecryptCommand,
  DeleteAliasCommand,
  GenerateDataKeyCommand,
  GenerateMacCommand,
  GetKeyPolicyCommand,
  GetPublicKeyCommand,
  ListAliasesCommand,
  UpdateAliasCommand,
  UpdateKeyDescriptionCommand,
  SignCommand,
  VerifyCommand,
  VerifyMacCommand,
  DescribeKeyCommand,
  DisableKeyCommand,
  EnableKeyCommand,
  EncryptCommand,
  KMSClient,
  ListKeysCommand,
  ScheduleKeyDeletionCommand,
} from "@aws-sdk/client-kms";
import {
  CreateFunctionCommand,
  DeleteFunctionCommand,
  GetFunctionConfigurationCommand,
  LambdaClient,
  UpdateFunctionConfigurationCommand,
} from "@aws-sdk/client-lambda";
import { createPublicKey, verify } from "node:crypto";
import { strToU8, zipSync } from "fflate";
import { CANCEL_DELETION_NOTE, KEY_STATES } from "@localconsole/core/kms";
import { isFlociNoteShown } from "@localconsole/core/shared";
import { derToPem } from "../../core/src/services/kms/keys.ts";
import {
  ACCOUNT_ID,
  consoleConfig,
  flociVersion,
  uniqueName,
  viaConsole,
  waitFor,
} from "./helpers.ts";

const PLAINTEXT = new TextEncoder().encode("xin chào");
const MISSING_KEY = "00000000-0000-0000-0000-000000000000";
const MIN_PENDING_DAYS = 7;
const DEFAULT_POLICY = "default";
const DATA_KEY_SPEC = "AES_256";
const DATA_KEY_BYTES = 32;

let kms: KMSClient;
let keyId = "";
const created: string[] = [];

const createKey = async (input: ConstructorParameters<typeof CreateKeyCommand>[0]) => {
  const { KeyMetadata } = await kms.send(new CreateKeyCommand(input));
  const id = KeyMetadata?.KeyId ?? "";
  created.push(id);
  return id;
};

const stateOf = async (id: string) =>
  (await kms.send(new DescribeKeyCommand({ KeyId: id }))).KeyMetadata?.KeyState;

beforeAll(async () => {
  kms = new KMSClient(viaConsole((await consoleConfig()).region));
  const { KeyMetadata } = await kms.send(new CreateKeyCommand({ Description: uniqueName("kms") }));
  keyId = KeyMetadata?.KeyId ?? "";
  created.push(keyId);
});

// Floci doesn't delete keys right away: scheduling deletion (7 days minimum) is the only cleanup
afterAll(async () => {
  for (const id of created) {
    await kms
      .send(new ScheduleKeyDeletionCommand({ KeyId: id, PendingWindowInDays: MIN_PENDING_DAYS }))
      .catch(() => undefined);
  }
});

describe("keys", () => {
  it("lists a new key as customer managed", async () => {
    const { Keys = [] } = await kms.send(new ListKeysCommand({}));
    expect(Keys.map((key) => key.KeyId)).toContain(keyId);

    const { KeyMetadata } = await kms.send(new DescribeKeyCommand({ KeyId: keyId }));
    expect(KeyMetadata?.KeyManager).toBe("CUSTOMER");
    expect(KeyMetadata?.KeyState).toBe("Enabled");
  });

  it("refuses to encrypt with a disabled key", async () => {
    await kms.send(new DisableKeyCommand({ KeyId: keyId }));
    await expect(
      kms.send(new EncryptCommand({ KeyId: keyId, Plaintext: PLAINTEXT })),
    ).rejects.toMatchObject({ name: "DisabledException" });

    await kms.send(new EnableKeyCommand({ KeyId: keyId }));
    expect(await stateOf(keyId)).toBe("Enabled");
  });

  it("schedules deletion, then cancelling leaves the key as the note says", async () => {
    await kms.send(
      new ScheduleKeyDeletionCommand({ KeyId: keyId, PendingWindowInDays: MIN_PENDING_DAYS }),
    );
    expect(await stateOf(keyId)).toBe("PendingDeletion");
    await expect(
      kms.send(new EncryptCommand({ KeyId: keyId, Plaintext: PLAINTEXT })),
    ).rejects.toMatchObject({ name: "KMSInvalidStateException" });

    await kms.send(new CancelKeyDeletionCommand({ KeyId: keyId }));
    expect(await stateOf(keyId)).toBe(
      isFlociNoteShown(CANCEL_DELETION_NOTE, await flociVersion())
        ? KEY_STATES.enabled
        : KEY_STATES.disabled,
    );
    await kms.send(new EnableKeyCommand({ KeyId: keyId }));
  });

  it("changes the description", async () => {
    const description = uniqueName("kms");
    await kms.send(new UpdateKeyDescriptionCommand({ KeyId: keyId, Description: description }));

    const { KeyMetadata } = await kms.send(new DescribeKeyCommand({ KeyId: keyId }));
    expect(KeyMetadata?.Description).toBe(description);
  });

  it("returns the default key policy as JSON", async () => {
    const { Policy } = await kms.send(
      new GetKeyPolicyCommand({ KeyId: keyId, PolicyName: DEFAULT_POLICY }),
    );
    expect(JSON.parse(Policy ?? "").Statement.length).toBeGreaterThan(0);
  });

  it("answers a missing key with NotFoundException and HTTP 400", async () => {
    await expect(kms.send(new DescribeKeyCommand({ KeyId: MISSING_KEY }))).rejects.toMatchObject({
      name: "NotFoundException",
      $metadata: { httpStatusCode: 400 },
    });
  });
});

describe("try it", () => {
  const MESSAGE = new TextEncoder().encode("xin chào");

  it("decrypts only with the same encryption context", async () => {
    const context = { app: "orders" };
    const { CiphertextBlob } = await kms.send(
      new EncryptCommand({ KeyId: keyId, Plaintext: PLAINTEXT, EncryptionContext: context }),
    );
    const { Plaintext } = await kms.send(
      new DecryptCommand({ CiphertextBlob, EncryptionContext: context }),
    );
    expect(new TextDecoder().decode(Plaintext)).toBe("xin chào");

    await expect(
      kms.send(new DecryptCommand({ CiphertextBlob, EncryptionContext: { app: "other" } })),
    ).rejects.toMatchObject({ name: "InvalidCiphertextException" });
  });

  it("verifies a signature and rejects another message", async () => {
    const id = await createKey({ KeySpec: "ECC_NIST_P256", KeyUsage: "SIGN_VERIFY" });
    const SigningAlgorithm = "ECDSA_SHA_256";
    const { Signature } = await kms.send(
      new SignCommand({ KeyId: id, Message: MESSAGE, SigningAlgorithm }),
    );
    const { SignatureValid } = await kms.send(
      new VerifyCommand({ KeyId: id, Message: MESSAGE, Signature, SigningAlgorithm }),
    );
    expect(SignatureValid).toBe(true);

    await expect(
      kms.send(
        new VerifyCommand({ KeyId: id, Message: PLAINTEXT.slice(1), Signature, SigningAlgorithm }),
      ),
    ).rejects.toMatchObject({ name: "KMSInvalidSignatureException" });
  });

  it("gives a public key that verifies the signature outside KMS", async () => {
    const id = await createKey({ KeySpec: "ECC_NIST_P256", KeyUsage: "SIGN_VERIFY" });
    const { Signature } = await kms.send(
      new SignCommand({ KeyId: id, Message: MESSAGE, SigningAlgorithm: "ECDSA_SHA_256" }),
    );
    const { PublicKey } = await kms.send(new GetPublicKeyCommand({ KeyId: id }));

    const pem = derToPem(Buffer.from(PublicKey ?? []).toString("base64"));
    expect(verify("sha256", MESSAGE, createPublicKey(pem), Signature ?? new Uint8Array())).toBe(
      true,
    );
  });

  it("generates a data key whose ciphertext decrypts to the same key", async () => {
    const { Plaintext, CiphertextBlob } = await kms.send(
      new GenerateDataKeyCommand({ KeyId: keyId, KeySpec: DATA_KEY_SPEC }),
    );
    expect(Plaintext?.length).toBe(DATA_KEY_BYTES);

    const decrypted = await kms.send(new DecryptCommand({ CiphertextBlob }));
    expect(decrypted.Plaintext).toEqual(Plaintext);
  });

  it("verifies a MAC", async () => {
    const id = await createKey({ KeySpec: "HMAC_256", KeyUsage: "GENERATE_VERIFY_MAC" });
    const MacAlgorithm = "HMAC_SHA_256";
    const { Mac } = await kms.send(
      new GenerateMacCommand({ KeyId: id, Message: MESSAGE, MacAlgorithm }),
    );
    const { MacValid } = await kms.send(
      new VerifyMacCommand({ KeyId: id, Message: MESSAGE, Mac, MacAlgorithm }),
    );
    expect(MacValid).toBe(true);
  });
});

describe("aliases", () => {
  it("creates an alias, then points it at another key", async () => {
    const other = await createKey({ Description: uniqueName("kms") });
    const AliasName = `alias/${uniqueName("kms")}`;
    const aliasesOf = async (id: string) =>
      ((await kms.send(new ListAliasesCommand({ KeyId: id }))).Aliases ?? []).map(
        (alias) => alias.AliasName,
      );
    try {
      await kms.send(new CreateAliasCommand({ AliasName, TargetKeyId: keyId }));
      expect(await aliasesOf(keyId)).toContain(AliasName);

      await kms.send(new UpdateAliasCommand({ AliasName, TargetKeyId: other }));
      expect(await aliasesOf(other)).toContain(AliasName);
      expect(await aliasesOf(keyId)).not.toContain(AliasName);

      const { CiphertextBlob } = await kms.send(
        new EncryptCommand({ KeyId: AliasName, Plaintext: PLAINTEXT }),
      );
      expect((await kms.send(new DecryptCommand({ CiphertextBlob }))).KeyId).toContain(other);
    } finally {
      await kms.send(new DeleteAliasCommand({ AliasName })).catch(() => undefined);
    }
  });
});

describe("lambda environment key", () => {
  // The console sends KMSKeyArn "" when the user removes the key: Floci must accept it and drop the key
  it("clears the key with an empty KMSKeyArn", async () => {
    const lambda = new LambdaClient(viaConsole((await consoleConfig()).region));
    const functionName = uniqueName("kmsfn");
    const { KeyMetadata } = await kms.send(
      new CreateKeyCommand({ Description: uniqueName("kms") }),
    );
    created.push(KeyMetadata?.KeyId ?? "");

    await lambda.send(
      new CreateFunctionCommand({
        FunctionName: functionName,
        Runtime: "nodejs22.x",
        Handler: "index.handler",
        Role: `arn:aws:iam::${ACCOUNT_ID}:role/lc-it-lambda`,
        Code: {
          ZipFile: zipSync({ "index.mjs": strToU8("export const handler = async () => 1;") }),
        },
        KMSKeyArn: KeyMetadata?.Arn,
      }),
    );
    try {
      const configuration = () =>
        lambda.send(new GetFunctionConfigurationCommand({ FunctionName: functionName }));
      await waitFor("function to be Active", async () =>
        (await configuration()).State === "Active" ? true : undefined,
      );
      expect((await configuration()).KMSKeyArn).toBe(KeyMetadata?.Arn);

      await lambda.send(
        new UpdateFunctionConfigurationCommand({ FunctionName: functionName, KMSKeyArn: "" }),
      );
      expect((await configuration()).KMSKeyArn || "").toBe("");
    } finally {
      await lambda.send(new DeleteFunctionCommand({ FunctionName: functionName }));
    }
  });
});
