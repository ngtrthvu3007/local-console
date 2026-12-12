import type { SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import { bindClient } from "#shared/utils/bindClient.ts";
import {
  cancelRotation,
  configureRotation,
  createSecret,
  deleteSecret,
  getSecret,
  getSecretValue,
  listRotatedSecrets,
  listSecrets,
  putSecretValue,
  rotateNow,
  saveRotation,
  updateDescription,
} from "./operations/secrets.ts";

export const createSecretsService = (secrets: SecretsManagerClient) =>
  bindClient(secrets, {
    listSecrets,
    listRotatedSecrets,
    createSecret,
    deleteSecret,
    getSecret,
    getSecretValue,
    putSecretValue,
    updateDescription,
    configureRotation,
    cancelRotation,
    saveRotation,
    rotateNow,
  });

export type SecretsService = ReturnType<typeof createSecretsService>;
