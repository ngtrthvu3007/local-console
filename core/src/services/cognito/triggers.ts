import type { LambdaConfigType } from "@aws-sdk/client-cognito-identity-provider";
import { isArnOrQualified } from "#shared/utils/arn.ts";

type TriggerDefinition = { key: keyof LambdaConfigType; label: string };

export const LAMBDA_TRIGGERS = [
  { key: "PreSignUp", label: "Pre sign-up" },
  { key: "PostConfirmation", label: "Post confirmation" },
  { key: "PreAuthentication", label: "Pre authentication" },
  { key: "PostAuthentication", label: "Post authentication" },
  { key: "PreTokenGeneration", label: "Pre token generation" },
  { key: "CustomMessage", label: "Custom message" },
  { key: "DefineAuthChallenge", label: "Define auth challenge" },
  { key: "CreateAuthChallenge", label: "Create auth challenge" },
  { key: "VerifyAuthChallengeResponse", label: "Verify auth challenge response" },
  { key: "UserMigration", label: "User migration" },
] as const satisfies readonly TriggerDefinition[];

export type TriggerKey = (typeof LAMBDA_TRIGGERS)[number]["key"];

// Custom senders need KMS: view only, kept as is on edit
const CUSTOM_SENDER_TRIGGERS = [
  { key: "CustomEmailSender", label: "Custom email sender" },
  { key: "CustomSMSSender", label: "Custom SMS sender" },
] as const satisfies readonly TriggerDefinition[];

// "" = None
export type TriggerSelection = Record<TriggerKey, string>;

// Edit replaces these keys; others (custom sender, KMSKeyID…) are kept
const REPLACED_KEYS: ReadonlySet<string> = new Set([
  ...LAMBDA_TRIGGERS.map(({ key }) => key),
  "PreTokenGenerationConfig" satisfies keyof LambdaConfigType,
]);

// IaC (Terraform, CDK) may set only the V2 config; Floci doesn't copy its LambdaArn to PreTokenGeneration
const triggerArnOf = (config: LambdaConfigType | undefined, key: TriggerKey): string | undefined =>
  key === "PreTokenGeneration"
    ? (config?.PreTokenGenerationConfig?.LambdaArn ?? config?.PreTokenGeneration)
    : config?.[key];

export function poolTriggerRows(
  config?: LambdaConfigType,
): { key: string; label: string; arn?: string; editable: boolean }[] {
  return [
    ...LAMBDA_TRIGGERS.map(({ key, label }) => ({
      key,
      label,
      arn: triggerArnOf(config, key),
      editable: true,
    })),
    ...CUSTOM_SENDER_TRIGGERS.flatMap(({ key, label }) => {
      const arn = config?.[key]?.LambdaArn;
      return arn ? [{ key, label, arn, editable: false }] : [];
    }),
  ];
}

export function triggerSelectionOf(config?: LambdaConfigType): TriggerSelection {
  // fromEntries loses the key type; mapping over LAMBDA_TRIGGERS covers every TriggerKey
  return Object.fromEntries(
    LAMBDA_TRIGGERS.map(({ key }) => [key, triggerArnOf(config, key) ?? ""]),
  ) as TriggerSelection;
}

export function toLambdaConfig(
  current: LambdaConfigType | undefined,
  selection: TriggerSelection,
): LambdaConfigType {
  const kept = Object.fromEntries(
    Object.entries(current ?? {}).filter(([key]) => !REPLACED_KEYS.has(key)),
  );

  const selected = Object.fromEntries(
    LAMBDA_TRIGGERS.filter(({ key }) => selection[key]).map(({ key }) => [key, selection[key]]),
  );

  const preTokenGenerationArn = selection.PreTokenGeneration;

  // The V2 config (from IaC) must point to the same function as PreTokenGeneration
  const preTokenGenerationConfig =
    current?.PreTokenGenerationConfig && preTokenGenerationArn
      ? { ...current.PreTokenGenerationConfig, LambdaArn: preTokenGenerationArn }
      : undefined;

  return {
    ...kept,
    ...selected,
    ...(preTokenGenerationConfig && { PreTokenGenerationConfig: preTokenGenerationConfig }),
  };
}

// Keep the current ARN (deleted function, version / alias) as an option so Save doesn't remove the trigger
export const functionOptionArns = (functionArns: string[], currentArn?: string): string[] =>
  currentArn && !functionArns.includes(currentArn) ? [...functionArns, currentArn] : functionArns;

export const triggerLabelsOf = (
  config: LambdaConfigType | undefined,
  functionArn: string,
): string[] =>
  poolTriggerRows(config)
    .filter(({ arn }) => arn && isArnOrQualified(arn, functionArn))
    .map(({ label }) => label);

export const isFunctionMissing = (arn: string, functionArns: string[]): boolean =>
  !functionArns.some((functionArn) => isArnOrQualified(arn, functionArn));

export const missingTriggers = (
  config: LambdaConfigType | undefined,
  functionArns: string[],
): TriggerKey[] =>
  LAMBDA_TRIGGERS.flatMap(({ key }) => {
    const arn = triggerArnOf(config, key);
    return arn && isFunctionMissing(arn, functionArns) ? [key] : [];
  });
