import type {
  AdditionalAuthenticationProvider,
  ApiKey,
  DataSource,
  CreateFunctionRequest,
  CreateResolverRequest,
  FunctionConfiguration,
  GraphqlApi,
  Resolver,
  UpdateGraphqlApiRequest,
} from "@aws-sdk/client-appsync";
import { Kind, buildSchema, isObjectType, parse } from "graphql";
import {
  MILLISECONDS_PER_SECOND,
  NOT_AVAILABLE,
  SECONDS_PER_DAY,
  SECONDS_PER_HOUR,
} from "#shared/constants.ts";
import { jsonObjectError } from "#shared/utils/json.ts";
import { decodeJwt, isExpired } from "#services/cognito/auth.ts";
import {
  API_KEY_DAYS,
  AUTH_LABELS,
  AUTH_TYPES,
  AUTHORIZATION_LOCKED,
  COGNITO_DEFAULT_ACTION,
  DATA_SOURCE_LOCKED,
  EDITABLE_AUTH_TYPES,
  FALLBACK_TYPES,
  isDataSourceKind,
  JS_RUNTIME,
  LAMBDA_AUTH_TYPE,
  QUERY_ALERTS,
  RESOLVER_KINDS,
  ROOT_TYPES,
  RUNTIME_LABELS,
  RUNTIMES,
  VTL_VERSION,
  type AuthType,
} from "./constants.ts";
import type { AuthorizationForm, DataSourceForm, FunctionForm, ResolverForm } from "./schemas.ts";

// ---------- Endpoint ----------

// Floci returns the FLOCI_HOSTNAME host (localhost.floci.io); apps on the dev machine use the configured Floci address
export const localEndpoint = (flociPublicUrl: string, graphqlUri: string) =>
  new URL(new URL(graphqlUri).pathname, flociPublicUrl).toString();

// Queries go through the console proxy (same origin) to avoid CORS
export const proxyGraphqlUrl = (proxyBase: string, graphqlUri: string) =>
  `${proxyBase}${new URL(graphqlUri).pathname}`;

// graphql-js doesn't know AppSync's scalars and directives; SDL using them won't parse without these
const APPSYNC_PRELUDE = `
scalar AWSDate
scalar AWSTime
scalar AWSDateTime
scalar AWSTimestamp
scalar AWSEmail
scalar AWSJSON
scalar AWSURL
scalar AWSPhone
scalar AWSIPAddress
directive @aws_api_key on OBJECT | FIELD_DEFINITION
directive @aws_iam on OBJECT | FIELD_DEFINITION
directive @aws_oidc on OBJECT | FIELD_DEFINITION
directive @aws_lambda on OBJECT | FIELD_DEFINITION
directive @aws_cognito_user_pools(cognito_groups: [String]) on OBJECT | FIELD_DEFINITION
directive @aws_auth(cognito_groups: [String]) on OBJECT | FIELD_DEFINITION
directive @aws_subscribe(mutations: [String]) on FIELD_DEFINITION
`;

interface SchemaType {
  name: string;
  fields: string[];
}

const rootOrder = (name: string) => {
  const index = ROOT_TYPES.indexOf(name);
  return index < 0 ? ROOT_TYPES.length : index;
};

// Floci's ListTypes is always empty, so read types / fields from the SDL. null = unparseable SDL
export function readSchema(sdl: string): SchemaType[] | null {
  try {
    const schema = buildSchema(`${APPSYNC_PRELUDE}\n${sdl}`);
    return Object.values(schema.getTypeMap())
      .filter(isObjectType)
      .filter((type) => !type.name.startsWith("__"))
      .map((type) => ({ name: type.name, fields: Object.keys(type.getFields()) }))
      .sort((a, b) => rootOrder(a.name) - rootOrder(b.name));
  } catch {
    return null;
  }
}

export const schemaTypeNames = (types: readonly SchemaType[] | null) =>
  types ? types.map(({ name }) => name) : FALLBACK_TYPES;

interface WrappedSchema {
  schema?: { definition?: unknown };
}

// AWS returns plain SDL; Floci wraps it in JSON {"schema":{"definition":"…"}}
export function sdlOfIntrospection(text: string): string {
  try {
    const parsed: WrappedSchema = JSON.parse(text);
    const definition = parsed.schema?.definition;
    return typeof definition === "string" ? definition : text;
  } catch {
    return text;
  }
}

export interface Operation {
  name?: string;
  kind: "query" | "mutation" | "subscription";
}

export function operationsOf(document: string): Operation[] {
  try {
    return parse(document).definitions.flatMap((definition) =>
      definition.kind === Kind.OPERATION_DEFINITION
        ? [{ name: definition.name?.value, kind: definition.operation }]
        : [],
    );
  } catch {
    return [];
  }
}

export function parseVariables(text: string): { value?: Record<string, unknown>; error?: string } {
  const error = jsonObjectError(text, "Variables must be a JSON object.");
  return error ? { error } : { value: JSON.parse(text.trim() || "{}") };
}

// Floci's line numbers in "Unknown type Foo [@28:1]" are off by ~27, so drop them
const LOCATION_SUFFIX = /\s*\[@\d+:\d+\]/g;

interface SchemaErrorDetails {
  detail?: { codeErrors?: { value?: string }[] };
}

export function schemaErrors(details?: string): string[] {
  if (!details) return [];

  try {
    const parsed: SchemaErrorDetails = JSON.parse(details);
    const messages = (parsed.detail?.codeErrors ?? []).flatMap(({ value }) =>
      value ? [value.replace(LOCATION_SUFFIX, "")] : [],
    );
    return messages.length ? messages : [details];
  } catch {
    return [details];
  }
}

export interface ResolverRow {
  typeName: string;
  fieldName: string;
  resolver?: Resolver;
  notInSchema: boolean;
}

// Resolvers on fields no longer in the schema (Floci accepts them) still get a row
export function resolverRows(
  types: readonly SchemaType[] | null,
  resolvers: readonly Resolver[],
): ResolverRow[] {
  if (!types)
    return resolvers.map((resolver) => ({
      typeName: resolver.typeName ?? "",
      fieldName: resolver.fieldName ?? "",
      resolver,
      notInSchema: false,
    }));

  const byType = (typeName: string) =>
    resolvers.filter((resolver) => resolver.typeName === typeName);

  const rows = types.flatMap(({ name, fields }) => {
    const own = byType(name);
    const find = (field: string) => own.find((resolver) => resolver.fieldName === field);
    const listed = ROOT_TYPES.includes(name) ? fields : fields.filter((field) => find(field));
    const gone = own.filter((resolver) => !fields.includes(resolver.fieldName ?? ""));

    return [
      ...listed.map((fieldName) => ({
        typeName: name,
        fieldName,
        resolver: find(fieldName),
        notInSchema: false,
      })),
      ...gone.map((resolver) => ({
        typeName: name,
        fieldName: resolver.fieldName ?? "",
        resolver,
        notInSchema: true,
      })),
    ];
  });
  return rows;
}

// ---------- Form resolver / function ↔ request ----------

export type CodeForm = Pick<ResolverForm, "runtime" | "code" | "request" | "response">;

const codeInput = ({ runtime, code, request, response }: CodeForm) =>
  runtime === RUNTIMES.js
    ? { runtime: { ...JS_RUNTIME }, code }
    : { requestMappingTemplate: request, responseMappingTemplate: response };

/** Floci keeps what an update leaves out: JS code has to be emptied, or it keeps running after a switch to VTL. */
export const clearedCode = ({ runtime }: CodeForm) =>
  runtime === RUNTIMES.vtl ? { code: "" } : {};

/** After a switch to VTL Floci still names the JS runtime, next to the emptied code. */
const runtimeOf = ({ runtime, code }: Pick<Resolver, "runtime" | "code">) =>
  runtime?.name === JS_RUNTIME.name && code !== "" ? RUNTIMES.js : RUNTIMES.vtl;

const codeForm = (source: Resolver | FunctionConfiguration): CodeForm => ({
  runtime: runtimeOf(source),
  code: source.code ?? "",
  request: source.requestMappingTemplate ?? "",
  response: source.responseMappingTemplate ?? "",
});

export function resolverInput(
  form: ResolverForm,
  typeName: string,
  fieldName: string,
): Omit<CreateResolverRequest, "apiId"> {
  const pipeline = form.kind === RESOLVER_KINDS.pipeline;
  return {
    typeName,
    fieldName,
    kind: form.kind,
    ...(pipeline
      ? { pipelineConfig: { functions: form.functionIds.filter(Boolean) } }
      : { dataSourceName: form.dataSourceName }),
    ...codeInput(form),
  };
}

export const formOfResolver = (resolver: Resolver): ResolverForm => ({
  kind: resolver.kind === RESOLVER_KINDS.pipeline ? RESOLVER_KINDS.pipeline : RESOLVER_KINDS.unit,
  dataSourceName: resolver.dataSourceName ?? "",
  functionIds: resolver.pipelineConfig?.functions ?? [],
  ...codeForm(resolver),
});

export const functionInput = (form: FunctionForm): Omit<CreateFunctionRequest, "apiId"> => ({
  name: form.name.trim(),
  dataSourceName: form.dataSourceName,
  ...(form.runtime === RUNTIMES.vtl ? { functionVersion: VTL_VERSION } : {}),
  ...codeInput(form),
});

export const formOfFunction = (fn: FunctionConfiguration): FunctionForm => ({
  name: fn.name ?? "",
  dataSourceName: fn.dataSourceName ?? "",
  ...codeForm(fn),
});

export function formOfDataSource(dataSource: DataSource): DataSourceForm {
  if (!isDataSourceKind(dataSource.type)) throw new Error(DATA_SOURCE_LOCKED);

  return {
    name: dataSource.name ?? "",
    type: dataSource.type,
    tableName: dataSource.dynamodbConfig?.tableName ?? "",
    functionArn: dataSource.lambdaConfig?.lambdaFunctionArn ?? "",
    description: dataSource.description ?? "",
  };
}

export const fieldLabel = (resolver: Pick<Resolver, "typeName" | "fieldName">) =>
  `${resolver.typeName}.${resolver.fieldName}`;

const add = (map: Map<string, string[]>, key: string | undefined, label: string) => {
  if (key) map.set(key, [...(map.get(key) ?? []), label]);
};

// Floci lets in-use data sources / functions be deleted and ListResolversByFunction is always empty,
// so the console finds usage itself
export function usageOf(
  resolvers: readonly Resolver[],
  functions: readonly FunctionConfiguration[],
) {
  const dataSources = new Map<string, string[]>();
  const functionUsers = new Map<string, string[]>();

  for (const resolver of resolvers) add(dataSources, resolver.dataSourceName, fieldLabel(resolver));

  const pipelineSteps = resolvers.flatMap((resolver) =>
    (resolver.pipelineConfig?.functions ?? []).map((id) => [id, fieldLabel(resolver)] as const),
  );
  for (const [functionId, label] of pipelineSteps) add(functionUsers, functionId, label);
  for (const fn of functions) add(dataSources, fn.dataSourceName, `function ${fn.name}`);

  return { dataSources, functions: functionUsers };
}

// UpdateGraphqlApi overwrites the whole config: resend every field so nothing the console doesn't edit is lost
export const baseUpdate = (api: GraphqlApi): UpdateGraphqlApiRequest => ({
  apiId: api.apiId,
  name: api.name,
  authenticationType: api.authenticationType,
  userPoolConfig: api.userPoolConfig,
  openIDConnectConfig: api.openIDConnectConfig,
  lambdaAuthorizerConfig: api.lambdaAuthorizerConfig,
  additionalAuthenticationProviders: api.additionalAuthenticationProviders,
  logConfig: api.logConfig,
  xrayEnabled: api.xrayEnabled,
  introspectionConfig: api.introspectionConfig,
  queryDepthLimit: api.queryDepthLimit,
  resolverCountLimit: api.resolverCountLimit,
});

interface AuthorizationChange {
  defaultType: AuthType;
  additional: AuthType[];
  userPoolId?: string;
  region: string;
}

/** Floci keeps userPoolConfig after the default leaves Cognito, so it counts only while Cognito is the default. */
export const managedPoolOf = (api: GraphqlApi) =>
  [api, ...(api.additionalAuthenticationProviders ?? [])].find(
    (provider) => provider.authenticationType === AUTH_TYPES.cognito,
  )?.userPoolConfig?.userPoolId;

export const lambdaAuthorizerOf = (api: GraphqlApi) =>
  [api, ...(api.additionalAuthenticationProviders ?? [])].find(
    (provider) => provider.authenticationType === LAMBDA_AUTH_TYPE,
  )?.lambdaAuthorizerConfig?.authorizerUri;

export function withAuthorization(
  api: GraphqlApi,
  { defaultType, additional, userPoolId, region }: AuthorizationChange,
): UpdateGraphqlApiRequest {
  const managedPool = managedPoolOf(api);
  const kept = (api.additionalAuthenticationProviders ?? []).filter(
    ({ authenticationType, userPoolConfig }) =>
      !EDITABLE_AUTH_TYPES.includes(authenticationType ?? "") ||
      (authenticationType === AUTH_TYPES.cognito && userPoolConfig?.userPoolId !== managedPool),
  );
  const pool = userPoolId ? { userPoolId, awsRegion: region } : undefined;
  // Same pool keeps the config IaC set (defaultAction DENY, appIdClientRegex…)
  const samePool = <T extends { userPoolId?: string }>(config?: T) =>
    config?.userPoolId === userPoolId ? config : undefined;
  const currentAdditional = api.additionalAuthenticationProviders?.find(
    (provider) =>
      provider.authenticationType === AUTH_TYPES.cognito &&
      provider.userPoolConfig?.userPoolId === managedPool,
  )?.userPoolConfig;
  const added = additional
    .filter((type) => type !== defaultType)
    .map((authenticationType): AdditionalAuthenticationProvider =>
      authenticationType === AUTH_TYPES.cognito
        ? { authenticationType, userPoolConfig: samePool(currentAdditional) ?? pool }
        : { authenticationType },
    );

  return {
    ...baseUpdate(api),
    authenticationType: defaultType,
    userPoolConfig:
      defaultType === AUTH_TYPES.cognito && pool
        ? (samePool(api.userPoolConfig) ?? { ...pool, defaultAction: COGNITO_DEFAULT_ACTION })
        : undefined,
    additionalAuthenticationProviders: [...added, ...kept],
  };
}

export function authTypesOf(api: GraphqlApi): AuthType[] {
  const types = [
    api.authenticationType,
    ...(api.additionalAuthenticationProviders ?? []).map((provider) => provider.authenticationType),
  ];
  return Object.values(AUTH_TYPES)
    .filter((type) => types.includes(type))
    .sort((a, b) => types.indexOf(a) - types.indexOf(b));
}

export const additionalTypesOf = (api: GraphqlApi) =>
  authTypesOf(api).filter((type) => type !== api.authenticationType);

export function authorizationFormOf(api: GraphqlApi): AuthorizationForm {
  const defaultType = authTypesOf(api).find((type) => type === api.authenticationType);
  if (!defaultType) throw new Error(AUTHORIZATION_LOCKED);

  return {
    defaultType,
    additional: additionalTypesOf(api),
    userPoolId: managedPoolOf(api) ?? "",
  };
}

// ---------- API key ----------

const toHour = (round: (hours: number) => number, seconds: number) =>
  round(seconds / SECONDS_PER_HOUR) * SECONDS_PER_HOUR;

/**
 * Epoch seconds. AppSync rounds the expiry down to the hour and then checks 1–365 days, so round
 * up to keep the days asked, but never past the longest expiry rounded down.
 */
export const apiKeyExpires = (days: number, nowMs: number) => {
  const now = Math.floor(nowMs / MILLISECONDS_PER_SECOND);

  return Math.min(
    toHour(Math.ceil, now + days * SECONDS_PER_DAY),
    toHour(Math.floor, now + API_KEY_DAYS.max * SECONDS_PER_DAY),
  );
};

export const authLabel = (type?: string) => (type ? (AUTH_LABELS[type] ?? type) : NOT_AVAILABLE);

export const runtimeLabel = (source?: Pick<Resolver, "runtime" | "code">) =>
  source ? RUNTIME_LABELS[runtimeOf(source)] : NOT_AVAILABLE;

export const dataSourceOptions = (dataSources: readonly DataSource[]) =>
  dataSources.flatMap(({ name }) => (name ? [{ value: name, label: name }] : []));

const HTTP_UNAUTHORIZED = 401;
const HTTP_BAD_GATEWAY = 502;
// Floci returns 502 with this error when the API has no schema
const NO_SCHEMA_ERROR = "GraphQLSchemaException";

export function queryAlert(status: number, body: string): string | undefined {
  if (status === HTTP_UNAUTHORIZED) return QUERY_ALERTS.unauthorized;
  if (status === HTTP_BAD_GATEWAY && body.includes(NO_SCHEMA_ERROR)) return QUERY_ALERTS.noSchema;
  return undefined;
}

export { moveAt } from "#shared/utils/array.ts";

export function tokenExpired(idToken: string, nowMs: number): boolean {
  try {
    const { exp } = decodeJwt(idToken).payload;
    return exp === undefined || isExpired(exp, nowMs);
  } catch {
    return true;
  }
}

export const isValidKey = (key: Pick<ApiKey, "expires">, nowMs: number) =>
  (key.expires ?? 0) * MILLISECONDS_PER_SECOND > nowMs;
