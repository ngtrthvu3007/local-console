import {
  CancelRotateSecretCommand,
  CreateSecretCommand,
  DeleteSecretCommand,
  DescribeSecretCommand,
  GetSecretValueCommand,
  PutSecretValueCommand,
  RotateSecretCommand,
  UpdateSecretCommand,
  paginateListSecrets,
  type SecretsManagerClient,
} from "@aws-sdk/client-secrets-manager";
import { collectPages } from "#shared/aws/pagination.ts";
import { isArnOrQualified } from "#shared/utils/arn.ts";
import { ROTATION_FUNCTION_REQUIRED } from "../constants.ts";
import type { RotationValues } from "../schemas.ts";

export interface NewSecret {
  name: string;
  value: string;
  description: string;
  kmsKeyId: string;
}

export interface RotationInput {
  lambdaArn: string;
  scheduleExpression: string;
}

// Secrets pending deletion aren't listed (AWS default)
export const listSecrets = (secrets: SecretsManagerClient) =>
  collectPages(paginateListSecrets({ client: secrets }, {}), (page) => page.SecretList);

export const listRotatedSecrets = async (secrets: SecretsManagerClient, functionArn: string) =>
  (await listSecrets(secrets)).flatMap(({ Name, RotationEnabled, RotationLambdaARN }) =>
    Name && RotationEnabled && RotationLambdaARN && isArnOrQualified(RotationLambdaARN, functionArn)
      ? [Name]
      : [],
  );

export const createSecret = (
  secrets: SecretsManagerClient,
  { name, value, description, kmsKeyId }: NewSecret,
) =>
  secrets.send(
    new CreateSecretCommand({
      Name: name,
      SecretString: value,
      Description: description || undefined,
      KmsKeyId: kmsKeyId || undefined,
    }),
  );

export const deleteSecret = (
  secrets: SecretsManagerClient,
  { name, recoveryDays }: { name: string; recoveryDays: number },
) => secrets.send(new DeleteSecretCommand({ SecretId: name, RecoveryWindowInDays: recoveryDays }));

export const getSecret = (secrets: SecretsManagerClient, name: string) =>
  secrets.send(new DescribeSecretCommand({ SecretId: name }));

export const getSecretValue = (secrets: SecretsManagerClient, name: string) =>
  secrets.send(new GetSecretValueCommand({ SecretId: name }));

export const putSecretValue = (secrets: SecretsManagerClient, name: string, value: string) =>
  secrets.send(new PutSecretValueCommand({ SecretId: name, SecretString: value }));

export const updateDescription = (
  secrets: SecretsManagerClient,
  name: string,
  description: string,
) => secrets.send(new UpdateSecretCommand({ SecretId: name, Description: description }));

// RotateImmediately false: only save the config, don't change the value unexpectedly
export const configureRotation = (
  secrets: SecretsManagerClient,
  name: string,
  { lambdaArn, scheduleExpression }: RotationInput,
) =>
  secrets.send(
    new RotateSecretCommand({
      SecretId: name,
      RotationLambdaARN: lambdaArn,
      RotationRules: { ScheduleExpression: scheduleExpression },
      RotateImmediately: false,
    }),
  );

export const cancelRotation = (secrets: SecretsManagerClient, name: string) =>
  secrets.send(new CancelRotateSecretCommand({ SecretId: name }));

export const saveRotation = async (
  secrets: SecretsManagerClient,
  name: string,
  values: RotationValues,
  wasEnabled: boolean,
) => {
  if (values.enabled) await configureRotation(secrets, name, values);
  else if (wasEnabled) await cancelRotation(secrets, name);
};

// No params: rotate now with the saved Lambda and schedule
export const rotateNow = async (secrets: SecretsManagerClient, name: string) => {
  const { RotationLambdaARN } = await getSecret(secrets, name);
  if (!RotationLambdaARN) throw new Error(ROTATION_FUNCTION_REQUIRED);
  return secrets.send(new RotateSecretCommand({ SecretId: name }));
};
