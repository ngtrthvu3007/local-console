import { useQuery } from "@tanstack/react-query";
import type { NewSecret, RotationInput } from "@localconsole/core/secretsmanager";
import { useInvalidatingMutation } from "@shared/hooks/useInvalidatingMutation.ts";
import { useSecretsService } from "./useSecretsService.ts";

const SECRETS_QUERY_ROOT = "secretsmanager";
const secretsQueryKey = [SECRETS_QUERY_ROOT, "secrets"];
const secretQueryKey = (name: string) => [SECRETS_QUERY_ROOT, "secret", name];
const VALUE = "value";

export function useSecrets() {
  const secrets = useSecretsService();

  return useQuery({ queryKey: secretsQueryKey, queryFn: secrets.listSecrets });
}

export function useCreateSecret() {
  const secrets = useSecretsService();

  return useInvalidatingMutation(
    (input: NewSecret) => secrets.createSecret(input),
    secretsQueryKey,
  );
}

export function useDeleteSecret() {
  const secrets = useSecretsService();

  return useInvalidatingMutation(secrets.deleteSecret, [SECRETS_QUERY_ROOT]);
}

export function useSecret(name: string) {
  const secrets = useSecretsService();

  return useQuery({
    queryKey: secretQueryKey(name),
    queryFn: () => secrets.getSecret(name),
    retry: false,
  });
}

// Fetched only when the user clicks Retrieve, like AWS
export function useSecretValue(name: string, enabled: boolean) {
  const secrets = useSecretsService();

  return useQuery({
    queryKey: [...secretQueryKey(name), VALUE],
    queryFn: () => secrets.getSecretValue(name),
    enabled,
    gcTime: 0,
  });
}

export function usePutSecretValue(name: string) {
  const secrets = useSecretsService();

  return useInvalidatingMutation(
    (value: string) => secrets.putSecretValue(name, value),
    secretQueryKey(name),
  );
}

export function useUpdateDescription(name: string) {
  const secrets = useSecretsService();

  return useInvalidatingMutation(
    (description: string) => secrets.updateDescription(name, description),
    secretQueryKey(name),
  );
}

export function useConfigureRotation(name: string) {
  const secrets = useSecretsService();

  return useInvalidatingMutation(
    (input: RotationInput) => secrets.configureRotation(name, input),
    secretQueryKey(name),
  );
}

export function useCancelRotation(name: string) {
  const secrets = useSecretsService();

  return useInvalidatingMutation(() => secrets.cancelRotation(name), secretQueryKey(name));
}

export function useRotateNow(name: string) {
  const secrets = useSecretsService();

  return useInvalidatingMutation(() => secrets.rotateNow(name), secretQueryKey(name));
}
