// Type-only SDK imports and no @shared: integration tests import this file
import type {
  EmailConfigurationType,
  UpdateUserPoolClientRequest,
  UpdateUserPoolRequest,
  UserPoolClientType,
  UserPoolType,
} from "@aws-sdk/client-cognito-identity-provider";
import { SES_IDENTITY_PREFIX } from "./constants.ts";
import type { EmailForm } from "./schemas.ts";

// AWS resets fields omitted from Update*, so resend every field the request accepts
const UPDATE_USER_POOL_FIELDS = [
  "Policies",
  "DeletionProtection",
  "LambdaConfig",
  "AutoVerifiedAttributes",
  "SmsVerificationMessage",
  "EmailVerificationMessage",
  "EmailVerificationSubject",
  "VerificationMessageTemplate",
  "SmsAuthenticationMessage",
  "UserAttributeUpdateSettings",
  "MfaConfiguration",
  "DeviceConfiguration",
  "EmailConfiguration",
  "SmsConfiguration",
  "UserPoolTags",
  "AdminCreateUserConfig",
  "UserPoolAddOns",
  "DcrConfiguration",
  "AccountRecoverySetting",
  "PoolName",
  "UserPoolTier",
  "KeyConfiguration",
  "IssuerConfiguration",
  "AcrConfiguration",
] as const satisfies readonly Exclude<keyof UpdateUserPoolRequest, "UserPoolId">[];

const UPDATE_USER_POOL_CLIENT_FIELDS = [
  "ClientName",
  "RefreshTokenValidity",
  "AccessTokenValidity",
  "IdTokenValidity",
  "TokenValidityUnits",
  "ReadAttributes",
  "WriteAttributes",
  "ExplicitAuthFlows",
  "SupportedIdentityProviders",
  "CallbackURLs",
  "LogoutURLs",
  "DefaultRedirectURI",
  "AllowedOAuthFlows",
  "AllowedOAuthScopes",
  "AllowedOAuthFlowsUserPoolClient",
  "AnalyticsConfiguration",
  "PreventUserExistenceErrors",
  "EnableTokenRevocation",
  "EnablePropagateAdditionalUserContextData",
  "AuthSessionValidity",
  "RefreshTokenRotation",
] as const satisfies readonly Exclude<
  keyof UpdateUserPoolClientRequest,
  "UserPoolId" | "ClientId"
>[];

// Fails to compile if the SDK adds a field missing here, instead of silently resetting config.
// Exported so noUnusedLocals skips it
type AssertNoMissingField<TMissing extends never> = TMissing;

export type UnlistedUserPoolFields = AssertNoMissingField<
  Exclude<keyof UpdateUserPoolRequest, "UserPoolId" | (typeof UPDATE_USER_POOL_FIELDS)[number]>
>;

// PublishSecretsInAWSSecretsManager: omitted keeps it, false deletes the secret permanently
type UnchangedWhenOmittedClientFields = "PublishSecretsInAWSSecretsManager";

export type UnlistedUserPoolClientFields = AssertNoMissingField<
  Exclude<
    keyof UpdateUserPoolClientRequest,
    | "UserPoolId"
    | "ClientId"
    | UnchangedWhenOmittedClientFields
    | (typeof UPDATE_USER_POOL_CLIENT_FIELDS)[number]
  >
>;

// Object.entries on SDK interfaces returns any, so the result merges into the request without `as`
const pickFields = (source: object, fields: readonly string[]) =>
  Object.fromEntries(Object.entries(source).filter(([field]) => fields.includes(field)));

// AWS rejects having both UnusedAccountValidityDays (deprecated) and TemporaryPasswordValidityDays
function withoutDeprecatedValidityDays(input: UpdateUserPoolRequest): UpdateUserPoolRequest {
  const adminCreateUserConfig = input.AdminCreateUserConfig;

  if (
    input.Policies?.PasswordPolicy?.TemporaryPasswordValidityDays === undefined ||
    adminCreateUserConfig?.UnusedAccountValidityDays === undefined
  )
    return input;

  const { UnusedAccountValidityDays: _dropped, ...keptConfig } = adminCreateUserConfig;
  return { ...input, AdminCreateUserConfig: keptConfig };
}

export function toUpdateUserPoolInput(
  pool: UserPoolType,
  change: Partial<UpdateUserPoolRequest>,
): UpdateUserPoolRequest {
  return withoutDeprecatedValidityDays({
    ...pickFields(pool, UPDATE_USER_POOL_FIELDS),
    ...change,
    UserPoolId: pool.Id,
  });
}

export function toUpdateUserPoolClientInput(
  client: UserPoolClientType,
  change: Partial<UpdateUserPoolClientRequest>,
): UpdateUserPoolClientRequest {
  return {
    ...pickFields(client, UPDATE_USER_POOL_CLIENT_FIELDS),
    ...change,
    UserPoolId: client.UserPoolId,
    ClientId: client.ClientId,
  };
}

// Keep ConfigurationSet while still on SES (not in the form); leaving SES drops it all, like Cognito's default
export function toEmailConfiguration(
  form: EmailForm,
  region: string,
  accountId: string,
  current?: EmailConfigurationType,
): EmailConfigurationType {
  if (form.source === "cognito")
    return {
      EmailSendingAccount: "COGNITO_DEFAULT",
      ...(current?.EmailSendingAccount !== "DEVELOPER" &&
        current?.ReplyToEmailAddress && { ReplyToEmailAddress: current.ReplyToEmailAddress }),
    };

  return {
    EmailSendingAccount: "DEVELOPER",
    SourceArn: `arn:aws:ses:${region}:${accountId}:${SES_IDENTITY_PREFIX}${form.identity}`,
    ...(form.from && { From: form.from }),
    ...(form.replyTo && { ReplyToEmailAddress: form.replyTo }),
    ...(current?.ConfigurationSet && { ConfigurationSet: current.ConfigurationSet }),
  };
}
