import type { AuthenticationType, DataSourceType } from "@aws-sdk/client-appsync";

export const COGNITO_DEFAULT_ACTION = "ALLOW";

export const AUTH_TYPES = {
  apiKey: "API_KEY",
  cognito: "AMAZON_COGNITO_USER_POOLS",
  iam: "AWS_IAM",
} as const satisfies Record<string, AuthenticationType>;
export const LAMBDA_AUTH_TYPE = "AWS_LAMBDA" as const satisfies AuthenticationType;
export type AuthType = (typeof AUTH_TYPES)[keyof typeof AUTH_TYPES];
export const EDITABLE_AUTH_TYPES: readonly string[] = Object.values(AUTH_TYPES);

export const AUTH_LABELS: Record<string, string> = {
  API_KEY: "API key",
  AMAZON_COGNITO_USER_POOLS: "Cognito user pool",
  AWS_IAM: "AWS IAM",
  OPENID_CONNECT: "OpenID Connect",
  [LAMBDA_AUTH_TYPE]: "Lambda",
};

// AppSync rule: extra auth modes can only call fields with the matching directive
export const AUTH_DIRECTIVES: Record<string, string> = {
  API_KEY: "@aws_api_key",
  AMAZON_COGNITO_USER_POOLS: "@aws_cognito_user_pools",
  AWS_IAM: "@aws_iam",
};

export const QUERY_ALERTS = {
  unauthorized: "Not authorized: check the key or sign in again.",
  noSchema: "Save a schema first.",
  subscription: "Floci doesn't support subscriptions.",
  signInExpired: "Your sign-in expired: sign in again.",
};
export const UNSUPPORTED_AUTH =
  "The console can't call this API: it uses OpenID Connect or Lambda authorization.";
export const SIGN_IN_UNFINISHED = "Finish signing in on the user pool page.";
export const additionalAuthNote = (directive: string) =>
  `Additional authorization: fields need ${directive} in the schema.`;

export const DATA_SOURCE_TYPES = {
  none: "NONE",
  dynamodb: "AMAZON_DYNAMODB",
  lambda: "AWS_LAMBDA",
} as const satisfies Record<string, DataSourceType>;
export type DataSourceKind = (typeof DATA_SOURCE_TYPES)[keyof typeof DATA_SOURCE_TYPES];

export const isDataSourceKind = (type?: string): type is DataSourceKind =>
  Object.values<string | undefined>(DATA_SOURCE_TYPES).includes(type);

export const DATA_SOURCE_LABELS: Record<string, string> = {
  NONE: "None",
  AMAZON_DYNAMODB: "DynamoDB table",
  AWS_LAMBDA: "Lambda function",
  HTTP: "HTTP",
  RELATIONAL_DATABASE: "Relational database",
};

// Floci doesn't run Lambda direct resolvers
export const LAMBDA_INVOKE_NOTE =
  "Floci passes arguments to Lambda only through an Invoke request; a resolver without code gets an empty event.";

export const RUNTIMES = { js: "js", vtl: "vtl" } as const;
export type Runtime = (typeof RUNTIMES)[keyof typeof RUNTIMES];
export const RUNTIME_LABELS: Record<Runtime, string> = { js: "JS", vtl: "VTL" };
export const JS_RUNTIME = { name: "APPSYNC_JS", runtimeVersion: "1.0.0" } as const;

export const VTL_VERSION = "2018-05-29";

export const RESOLVER_KINDS = { unit: "UNIT", pipeline: "PIPELINE" } as const;

// AWS allows 1–365 days; Floci defaults to 7 and rejects less than 1 day
export const API_KEY_DAYS = { min: 1, max: 365, default: 7 } as const;

// Floci saves a schema in ~1 second
export const SCHEMA_POLL = { intervalMs: 1000, timeoutMs: 30_000 } as const;
export const SCHEMA_STATUS = { success: "SUCCESS", failed: "FAILED" } as const;

export const ORPHANED_RESOLVERS_PREFIX = "Delete these resolvers first";
export const orphanedResolversMessage = (labels: readonly string[]) =>
  `${ORPHANED_RESOLVERS_PREFIX}, or keep their fields in the schema: ${labels.join(", ")}.`;

export const API_NAME_MAX_LENGTH = 65;
export const API_NAME_PATTERN = /^[A-Za-z0-9_\- ]+$/;
export const RESOURCE_NAME_PATTERN = /^[A-Za-z0-9_]+$/;

export const ROOT_TYPES = ["Query", "Mutation", "Subscription"];

/** The types to look at when the schema can't be read: resolvers are listed per type. */
export const FALLBACK_TYPES = ROOT_TYPES.slice(0, 2);

export const SCHEMA_TIMEOUT = "Floci is still processing the schema. Check it again in a moment.";
export const SCHEMA_SAVE_NOTE = "Saving takes a moment: Floci checks the schema first.";
export const CODE_CHECK_NOTE =
  "Floci checks the code only when a query runs: run one in Queries after saving.";
export const DELETE_API_NOTE =
  "Deletes the schema, data sources, resolvers, functions and API keys.";

export const DATA_SOURCE_LOCKED = "Edit this data source with CDK.";
export const AUTHORIZATION_LOCKED = "Edit this authorization with CDK.";
export const DATA_SOURCE_TYPE_LOCKED = "A data source can't change its type.";
export const RESOLVER_KIND_LOCKED = "A resolver can't change between unit and pipeline.";
export const notInSchemaMessage = (field: string) => `${field} is not in the schema.`;
