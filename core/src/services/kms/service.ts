import type { KMSClient } from "@aws-sdk/client-kms";
import { bindClient } from "#shared/utils/bindClient.ts";
import { deleteAlias, saveAlias } from "./operations/aliases.ts";
import {
  decrypt,
  encrypt,
  generateDataKey,
  generateMac,
  getPublicKey,
  sign,
  verify,
  verifyMac,
} from "./operations/crypto.ts";
import {
  createKey,
  getKey,
  getKeyPolicy,
  keyAction,
  keyExists,
  listAliases,
  listKeyOptions,
  listKeys,
  updateDescription,
} from "./operations/keys.ts";

export const createKmsService = (kms: KMSClient) => ({
  ...bindClient(kms, {
    listKeys,
    getKey,
    keyExists,
    keyAction,
    getKeyPolicy,
    updateDescription,
    createKey,
    listKeyOptions,
    saveAlias,
    deleteAlias,
    encrypt,
    decrypt,
    generateDataKey,
    sign,
    verify,
    generateMac,
    verifyMac,
    getPublicKey,
  }),
  // Takes no arguments: react-query calls queryFn with its context, which must not leak into keyId
  listAliases: () => listAliases(kms),
});
