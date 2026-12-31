import type { AliasListEntry, KeyListEntry, KeyMetadata } from "@aws-sdk/client-kms";
import type { KeyValue } from "#shared/types/keyValue.ts";
import { NOT_AVAILABLE } from "#shared/constants.ts";
import { isFlociNoteShown, staticFlociNoteText } from "#shared/floci/version.ts";
import {
  ALIAS_PREFIX,
  AWS_ALIAS_PREFIX,
  CANCEL_DELETION_NOTE,
  KEY_STATES,
  KEY_USAGE_LABELS,
  KMS_NOT_FOUND_ERROR,
  STAYS_DISABLED_NOTE,
  SYMMETRIC_SPEC,
} from "./constants.ts";

const KEY_ARN_MARKER = ":key/";
const ALIAS_ARN_MARKER = ":alias/";
const PEM_LINE_LENGTH = 64;
const PEM_HEADER = "-----BEGIN PUBLIC KEY-----";
const PEM_FOOTER = "-----END PUBLIC KEY-----";
const WHITESPACE = /\s/g;

const keyIdOf = (value: string) => value.split(KEY_ARN_MARKER)[1] ?? value;

export function keyLabel(value: string): string {
  const alias = value.split(ALIAS_ARN_MARKER)[1];
  if (alias) return `${ALIAS_PREFIX}${alias}`;
  return keyIdOf(value);
}

export const aliasesOf = (aliases: readonly AliasListEntry[], keyId: string) =>
  aliases.flatMap(({ AliasName, TargetKeyId }) =>
    AliasName && TargetKeyId === keyId ? [AliasName] : [],
  );

export const aliasNames = (aliases: readonly AliasListEntry[]) =>
  aliases.flatMap(({ AliasName }) => (AliasName ? [AliasName] : []));

export const normalizeAlias = (input: string) => {
  const name = input.trim();
  return name.startsWith(ALIAS_PREFIX) ? name : `${ALIAS_PREFIX}${name}`;
};

export const keyTypeLabel = (meta: Pick<KeyMetadata, "KeySpec">) =>
  meta.KeySpec === SYMMETRIC_SPEC ? "Symmetric" : (meta.KeySpec ?? NOT_AVAILABLE);

export const keyUsageLabel = (usage?: string) =>
  (usage && KEY_USAGE_LABELS[usage]) || NOT_AVAILABLE;

export function cancelDeletionText(flociVersion: string | undefined): string {
  if (!flociVersion) return staticFlociNoteText(CANCEL_DELETION_NOTE);
  return isFlociNoteShown(CANCEL_DELETION_NOTE, flociVersion)
    ? CANCEL_DELETION_NOTE.text
    : STAYS_DISABLED_NOTE;
}

const isAwsManagedAlias = (name: string) => name.startsWith(AWS_ALIAS_PREFIX);

export function derToPem(base64Der: string): string {
  const lines = base64Der.match(new RegExp(`.{1,${PEM_LINE_LENGTH}}`, "g")) ?? [];
  return [PEM_HEADER, ...lines, PEM_FOOTER].join("\n");
}

// Pasted ciphertext / signatures often contain line breaks and spaces
export function parseBase64(text: string): Uint8Array {
  try {
    return Uint8Array.fromBase64(text.replace(WHITESPACE, ""));
  } catch {
    throw new Error("Not valid base64.");
  }
}

export const KEY_ACTIONS = {
  enable: "enable",
  disable: "disable",
  scheduleDeletion: "scheduleDeletion",
  cancelDeletion: "cancelDeletion",
} as const;
export type KeyAction = (typeof KEY_ACTIONS)[keyof typeof KEY_ACTIONS];

export const ACTION_ALLOWED: Record<KeyAction, (state: string) => boolean> = {
  enable: (state) => state === KEY_STATES.disabled,
  disable: (state) => state === KEY_STATES.enabled,
  scheduleDeletion: (state) => state === KEY_STATES.enabled || state === KEY_STATES.disabled,
  cancelDeletion: (state) => state === KEY_STATES.pendingDeletion,
};

export const isKeyMissing = (error: unknown) =>
  (error as { name?: string } | undefined)?.name === KMS_NOT_FOUND_ERROR;

interface KeyOption {
  value: string;
  label: string;
  description?: string;
}

// AWS managed keys (alias/aws/…) are already the service's default option, so skip them
export function keyOptions(
  keys: readonly KeyListEntry[],
  aliases: readonly AliasListEntry[],
): KeyOption[] {
  const awsManaged = new Set(
    aliases.flatMap(({ AliasName, TargetKeyId }) =>
      AliasName && TargetKeyId && isAwsManagedAlias(AliasName) ? [TargetKeyId] : [],
    ),
  );

  return keys.flatMap(({ KeyId, KeyArn }) => {
    if (!KeyId || !KeyArn || awsManaged.has(KeyId)) return [];
    const [alias] = aliasesOf(aliases, KeyId);
    return [{ value: KeyArn, label: alias ?? KeyId, description: alias && KeyId }];
  });
}

export function contextOf(entries: readonly KeyValue[]): Record<string, string> | undefined {
  const filled = entries.filter(({ key }) => key.trim());
  return filled.length
    ? Object.fromEntries(filled.map(({ key, value }) => [key.trim(), value]))
    : undefined;
}

export const defaultKeyLabel = (service: string) => `aws/${service} (default)`;

// Floci lists RSAES_OAEP_SHA_1 before SHA_256; pick SHA_256 as AWS recommends
const PREFERRED_RSA_ALGORITHM = "RSAES_OAEP_SHA_256";
export const preferredRsaAlgorithm = <T extends string>(algorithms: readonly T[]) =>
  algorithms.find((algorithm) => algorithm === PREFERRED_RSA_ALGORITHM) ?? algorithms[0];

export const awsManagedAlias = (service: string) => `${AWS_ALIAS_PREFIX}${service}`;
