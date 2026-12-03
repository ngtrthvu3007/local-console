import { SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import { createSecretsService } from "@localconsole/core/secretsmanager";
import { useCoreService } from "@shared/aws.ts";

export const useSecretsService = () => useCoreService(SecretsManagerClient, createSecretsService);
