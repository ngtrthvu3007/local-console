import type {
  ApiKey,
  DataSource,
  FunctionConfiguration,
  GraphqlApi,
  Resolver,
} from "@aws-sdk/client-appsync";
import { z } from "zod";
import {
  additionalAuthNote,
  additionalTypesOf,
  API_KEY_DEFAULTS,
  API_TABS,
  apiKeySchema,
  APPSYNC_SERVICE_ID,
  appsyncRoutes,
  AUTH_DIRECTIVES,
  AUTH_TYPES,
  authorizationFormOf,
  authorizationSchema,
  authTypesOf,
  baseUpdate,
  CODE_CHECK_NOTE,
  CREATE_API_DEFAULTS,
  createApiSchema,
  DATA_SOURCE_DEFAULTS,
  DATA_SOURCE_TYPES,
  dataSourceSchema,
  DELETE_API_NOTE,
  fieldLabel,
  formOfDataSource,
  formOfFunction,
  formOfResolver,
  functionSchema,
  isValidKey,
  LAMBDA_INVOKE_NOTE,
  localEndpoint,
  managedPoolOf,
  newFunctionForm,
  newResolverForm,
  readSchema,
  renameSchema,
  RESOLVER_KINDS,
  resolverRows,
  resolverSchema,
  runGraphql,
  RUNTIMES,
  SCHEMA_SAVE_NOTE,
  schemaTypeNames,
  SIGN_IN_UNFINISHED,
  UNSUPPORTED_AUTH,
  withAuthorization,
  type ApiTab,
  type AuthorizationForm,
  type AuthType,
  type QueryAuth,
  type CodeForm,
  type ResolverRow,
} from "@localconsole/core/appsync";
import {
  APP_DATA_WARNING,
  ARN_PREFIX,
  GET_METHOD,
  LIST_METHOD,
  MCP_MAX_TEXT_CHARS,
} from "../constants.ts";
import {
  epochSecondsToIso,
  formInput,
  nameOf,
  onlyWith,
  pageShape,
  parseForm,
  renamedFormInput,
  required,
  requiredUnlessList,
  sentFields,
  withoutEmpty,
} from "../input.ts";
import { toArn } from "../references.ts";
import type { Services } from "../services.ts";
import { jsonOrText, ok, page, tooLargeForMcp, truncateText } from "../result.ts";
import {
  CREATES,
  defineTool,
  DESTROYS,
  READ_ONLY,
  UPDATES,
  type ToolContext,
  type ToolGroup,
} from "../tool.ts";
import { agentText } from "../wording.ts";

const DATA_SOURCE_INPUT = { dataSourceName: "dataSource" };

const SCHEMA_METHOD = "schema";
const RESOLVERS_METHOD = "resolvers";
const DATA_SOURCES_METHOD = "data_sources";
const FUNCTIONS_METHOD = "functions";
const API_KEYS_METHOD = "api_keys";
const TYPE_NAME_REQUIRED = "Send typeName with fieldName.";
const SCHEMA_LABEL = "The schema";
const CODE_LABEL = "The code";
const NO_API_CHANGES = "Send name, defaultType, additional or userPool.";
const USER_POOL_UNUSED = "userPool is for Cognito authorization only.";
const NO_VALID_KEY = "No valid API key: create one with appsync_create_api_key.";
const SIGN_IN_REQUIRED = `Send auth with type ${AUTH_TYPES.cognito}, client, username and password.`;
const CODE_NOTE = agentText(CODE_CHECK_NOTE);
const FIRST_DATA_SOURCE_NOTE =
  "Without dataSource a new one uses the first that appsync_read_api method data_sources lists; the result names it.";

const functionNotFound = (functionId: string) => `Function ${functionId} not found.`;

const apiId = nameOf("api").describe("API ID, from appsync_read_api method list.");
const typeName = nameOf("typeName").describe("GraphQL type, for example Query.");
const fieldName = nameOf("fieldName").describe("Field of the type, for example getTodo.");
const functionId = nameOf("functionId").describe("Function ID.");
const apiKey = nameOf("apiKey").describe("The key itself, as in appsync_read_api method api_keys.");
const dataSourceName = nameOf("dataSource").describe("Data source name.");
const codeFields = {
  runtime: resolverSchema.shape.runtime
    .optional()
    .describe("js or vtl. Default for a new one: js."),
  code: z
    .string()
    .optional()
    .describe(
      "For runtime js: a module that exports request(ctx) and response(ctx). Default for a new one: a template for its data source.",
    ),
  request: z.string().optional().describe("For runtime vtl: the request mapping template."),
  response: z.string().optional().describe("For runtime vtl: the response mapping template."),
};

const apiUrl = ({ consoleUrl }: ToolContext, id: string, tab?: ApiTab) =>
  consoleUrl(appsyncRoutes.api(id, tab));

/** Floci answers the list calls of an unknown API with an empty list, so a wrong ID would read as an empty API. */
async function apiOrThrow({ services }: ToolContext, id: string) {
  const api = await services.appsync.getApi(id);
  if (!api) throw new Error(`API ${id} not found.`);

  return api;
}

const graphqlUri = (api: GraphqlApi) => api.uris?.GRAPHQL ?? "";

const apiView = ({ services }: ToolContext, api: GraphqlApi) => ({
  api: api.apiId,
  name: api.name,
  authType: api.authenticationType,
  endpoint: localEndpoint(services.flociPublicUrl, graphqlUri(api)),
});

const apiDetails = (context: ToolContext, api: GraphqlApi) =>
  withoutEmpty({
    ...apiView(context, api),
    arn: api.arn,
    additional: additionalTypesOf(api),
    userPool: managedPoolOf(api),
    composeEndpoint: graphqlUri(api),
  });

/** Code can be sent back to a write tool, so it comes whole or not at all. */
function codeView({ runtime, code, request, response }: CodeForm, url: string) {
  const view = runtime === RUNTIMES.js ? { code } : { request, response };
  if (Object.values(view).join("").length > MCP_MAX_TEXT_CHARS)
    throw tooLargeForMcp(CODE_LABEL, url);

  return view;
}

const resolverView = (resolver: Resolver) => {
  const { kind, runtime } = formOfResolver(resolver);

  return {
    kind,
    dataSource: resolver.dataSourceName,
    functionIds: resolver.pipelineConfig?.functions,
    runtime,
  };
};

const resolverRowView = ({ resolver, notInSchema, ...field }: ResolverRow) =>
  withoutEmpty({
    ...field,
    ...(resolver && resolverView(resolver)),
    notInSchema: notInSchema || undefined,
  });

const dataSourceView = (dataSource: DataSource) =>
  withoutEmpty({
    dataSource: dataSource.name,
    type: dataSource.type,
    table: dataSource.dynamodbConfig?.tableName,
    function: dataSource.lambdaConfig?.lambdaFunctionArn,
    description: dataSource.description,
  });

const functionView = (fn: FunctionConfiguration, users: ReadonlyMap<string, string[]>) =>
  withoutEmpty({
    functionId: fn.functionId,
    name: fn.name,
    dataSource: fn.dataSourceName,
    runtime: formOfFunction(fn).runtime,
    usedBy: users.get(fn.functionId ?? ""),
  });

const apiKeyView = (key: ApiKey) =>
  withoutEmpty({
    apiKey: key.id,
    description: key.description,
    expires: epochSecondsToIso(key.expires),
    expired: !isValidKey(key, Date.now()) || undefined,
  });

async function listResolverRows({ services }: ToolContext, id: string, type?: string) {
  const types = readSchema((await services.appsync.getSchema(id)) ?? "");
  const resolvers = await services.appsync.listResolvers(id, schemaTypeNames(types));
  const rows = resolverRows(types, resolvers);

  return type ? rows.filter((row) => row.typeName === type) : rows;
}

const findResolver = async (
  { services }: ToolContext,
  id: string,
  field: { typeName: string; fieldName: string },
) =>
  (await services.appsync.listResolvers(id, [field.typeName])).find(
    (resolver) => resolver.fieldName === field.fieldName,
  );

const readApi = defineTool({
  name: "appsync_read_api",
  description:
    "Reads AppSync GraphQL APIs. method list: every API with its default authType and endpoint; get: one API with the additional authorization types, user pool and composeEndpoint (for containers in the same compose); schema: the SDL; resolvers: the fields of Query, Mutation and Subscription with their resolvers, and every other field that has one (typeName keeps one type; typeName with fieldName gets one resolver with its code); data_sources; functions: the pipeline functions and the resolvers that run them (functionId gets one with its code); api_keys: the keys with their expiry.",
  inputSchema: z
    .strictObject({
      method: z.enum([
        LIST_METHOD,
        GET_METHOD,
        SCHEMA_METHOD,
        RESOLVERS_METHOD,
        DATA_SOURCES_METHOD,
        FUNCTIONS_METHOD,
        API_KEYS_METHOD,
      ]),
      api: apiId.optional().describe("API ID. Required unless method is list."),
      typeName: typeName.optional().describe("For resolvers: only this GraphQL type."),
      fieldName: fieldName
        .optional()
        .describe("For resolvers, with typeName: the resolver of this field."),
      functionId: functionId.optional().describe("For functions: only this function."),
      ...pageShape,
    })
    .superRefine(requiredUnlessList("api"))
    .superRefine(
      onlyWith("method", {
        typeName: [RESOLVERS_METHOD],
        fieldName: [RESOLVERS_METHOD],
        functionId: [FUNCTIONS_METHOD],
      }),
    )
    .refine((input) => !input.fieldName || input.typeName, TYPE_NAME_REQUIRED),
  annotations: READ_ONLY,
  handler: async ({ method, limit, nextToken, ...input }, context) => {
    const { appsync } = context.services;

    if (method === LIST_METHOD) {
      const { items, ...rest } = page(await appsync.listApis(), limit, nextToken);

      return ok(
        { ...rest, items: items.map((api) => apiView(context, api)) },
        context.consoleUrl(appsyncRoutes.apis),
      );
    }

    const id = required(input.api, "api");
    const api = await apiOrThrow(context, id);

    if (method === GET_METHOD)
      return ok(apiDetails(context, api), apiUrl(context, id, API_TABS.settings));

    if (method === SCHEMA_METHOD) {
      const url = apiUrl(context, id);
      const schema = (await appsync.getSchema(id)) ?? "";
      if (schema.length > MCP_MAX_TEXT_CHARS) throw tooLargeForMcp(SCHEMA_LABEL, url);

      return ok(withoutEmpty({ schema }), url);
    }

    if (method === RESOLVERS_METHOD) {
      if (input.typeName && input.fieldName) {
        const field = { typeName: input.typeName, fieldName: input.fieldName };
        const resolver = await findResolver(context, id, field);
        if (!resolver) throw new Error(`Resolver ${fieldLabel(field)} not found.`);
        const url = context.consoleUrl(appsyncRoutes.resolver(id, field.typeName, field.fieldName));

        return ok(
          withoutEmpty({
            ...field,
            ...resolverView(resolver),
            ...codeView(formOfResolver(resolver), url),
          }),
          url,
        );
      }

      const rows = await listResolverRows(context, id, input.typeName);
      const { items, ...rest } = page(rows, limit, nextToken);

      return ok({ ...rest, items: items.map(resolverRowView) }, apiUrl(context, id));
    }

    if (method === DATA_SOURCES_METHOD) {
      const { items, ...rest } = page(await appsync.listDataSources(id), limit, nextToken);

      return ok(
        { ...rest, items: items.map(dataSourceView) },
        apiUrl(context, id, API_TABS.dataSources),
      );
    }

    if (method === FUNCTIONS_METHOD) {
      const [functions, usage] = await Promise.all([
        appsync.listFunctions(id),
        appsync.apiUsage(id),
      ]);

      if (input.functionId) {
        const fn = functions.find((candidate) => candidate.functionId === input.functionId);
        if (!fn) throw new Error(functionNotFound(input.functionId));
        const url = context.consoleUrl(appsyncRoutes.function(id, input.functionId));

        return ok(
          { ...functionView(fn, usage.functions), ...codeView(formOfFunction(fn), url) },
          url,
        );
      }

      const { items, ...rest } = page(functions, limit, nextToken);

      return ok(
        { ...rest, items: items.map((fn) => functionView(fn, usage.functions)) },
        apiUrl(context, id, API_TABS.functions),
      );
    }

    const { items, ...rest } = page(await appsync.listApiKeys(id), limit, nextToken);

    return ok({ ...rest, items: items.map(apiKeyView) }, apiUrl(context, id, API_TABS.settings));
  },
});

const authInput = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal(AUTH_TYPES.apiKey),
    apiKey: apiKey.optional().describe("Default: the first key that has not expired."),
  }),
  z.strictObject({
    type: z.literal(AUTH_TYPES.cognito),
    client: nameOf("client").describe("App client ID of the API's user pool."),
    username: nameOf("username"),
    password: z.string().min(1),
  }),
  z.strictObject({ type: z.literal(AUTH_TYPES.iam) }),
]);
type AuthInput = z.output<typeof authInput>;

function defaultAuth(type: AuthType): AuthInput {
  if (type === AUTH_TYPES.cognito) throw new Error(SIGN_IN_REQUIRED);

  return { type };
}

async function queryAuth(
  { services }: ToolContext,
  api: GraphqlApi,
  sent?: AuthInput,
): Promise<QueryAuth> {
  const types = authTypesOf(api);
  if (!types.length) throw new Error(UNSUPPORTED_AUTH);
  const auth = sent ?? defaultAuth(types[0]);
  if (!types.includes(auth.type))
    throw new Error(`This API doesn't use ${auth.type}. It uses ${types.join(", ")}.`);

  if (auth.type === AUTH_TYPES.iam) return { type: auth.type, region: services.region };

  if (auth.type === AUTH_TYPES.apiKey) {
    const key =
      auth.apiKey ??
      (await services.appsync.listApiKeys(api.apiId ?? "")).find((candidate) =>
        isValidKey(candidate, Date.now()),
      )?.id;
    if (!key) throw new Error(NO_VALID_KEY);

    return { type: auth.type, key };
  }

  const { username, password } = auth;
  const client = await services.cognito.getClient(managedPoolOf(api) ?? "", auth.client);
  const result = await services.cognito.signIn({ client, username, password });
  if (result.kind !== "tokens" || !result.tokens.IdToken) throw new Error(SIGN_IN_UNFINISHED);

  return { type: auth.type, token: result.tokens.IdToken };
}

const runQuery = defineTool({
  name: "appsync_run_query",
  description: `Runs a GraphQL query or mutation against an API in Floci, like an app would. The resolver code may change data. A GraphQL error is a result, not an error: read errors in body. Without auth it uses the API's default authorization. ${additionalAuthNote(Object.values(AUTH_DIRECTIVES).join(" / "))} A user with a temporary password signs in with cognito_sign_in_user first. Subscriptions don't run in Floci. ${APP_DATA_WARNING}`,
  inputSchema: z.strictObject({
    api: apiId,
    query: z.string().min(1).describe("GraphQL document."),
    variables: z
      .record(z.string(), z.unknown())
      .optional()
      .describe("Values of the query's variables."),
    operationName: nameOf("operationName")
      .optional()
      .describe("Operation to run when the document has several. Default: the first one."),
    auth: authInput.optional(),
  }),
  annotations: CREATES,
  handler: async ({ api: id, auth, ...run }, context) => {
    const { flociUrl, flociPublicUrl } = context.services;
    const api = await apiOrThrow(context, id);
    const { text, alert, ...result } = await runGraphql(
      {
        ...run,
        api,
        auth: await queryAuth(context, api, auth),
        proxyBase: flociUrl,
        flociInternalUrl: flociUrl,
      },
      fetch,
    );
    const body = truncateText(text);

    return ok(
      withoutEmpty({
        ...result,
        body: body.truncated ? body.text : jsonOrText(body.text),
        truncated: body.truncated || undefined,
        alert,
        endpoint: localEndpoint(flociPublicUrl, graphqlUri(api)),
      }),
      apiUrl(context, id, API_TABS.queries),
    );
  },
});

const createApi = defineTool({
  name: "appsync_create_api",
  description:
    "Creates a GraphQL API with a sample schema; with API key authorization it also gets a key. setupError: the API exists, but its schema or key is missing.",
  inputSchema: renamedFormInput(
    createApiSchema,
    CREATE_API_DEFAULTS,
    {},
    { userPoolId: { to: "userPool", describe: "Cognito user pool ID, for Cognito only." } },
  ),
  annotations: CREATES,
  handler: async (values, context) => {
    const { appsync, cognito } = context.services;
    const usesCognito = values.authType === AUTH_TYPES.cognito;
    if (usesCognito) await cognito.getUserPool(values.userPoolId);
    else if (values.userPoolId) throw new Error(USER_POOL_UNUSED);

    const { apiId: id, setupError } = await appsync.createApi(values);

    return ok(withoutEmpty({ api: id, setupError }), apiUrl(context, id));
  },
});

async function authorizationUpdate(
  { services }: ToolContext,
  api: GraphqlApi,
  sent: Partial<AuthorizationForm>,
) {
  const values = parseForm(
    authorizationSchema,
    { ...authorizationFormOf(api), ...sent },
    { userPoolId: "userPool" },
  );
  const usesCognito = [values.defaultType, ...values.additional].includes(AUTH_TYPES.cognito);
  if (sent.userPoolId && !usesCognito) throw new Error(USER_POOL_UNUSED);
  if (sent.userPoolId) await services.cognito.getUserPool(sent.userPoolId);

  return withAuthorization(api, { ...values, region: services.region });
}

const updateApi = defineTool({
  name: "appsync_update_api",
  description:
    "Renames an API or changes its authorization: fields not sent stay as they are. Changing defaultType removes the old default: list it in additional to keep it. additional replaces the whole set. Clients using a type that is gone get 401; types the console can't edit (OpenID Connect, Lambda) stay.",
  inputSchema: z
    .strictObject({
      api: apiId,
      name: renameSchema.shape.name.optional(),
      defaultType: authorizationSchema.shape.defaultType
        .optional()
        .describe("Default authorization (authType in appsync_read_api)."),
      additional: authorizationSchema.shape.additional
        .optional()
        .describe("Additional authorization types. [] removes them."),
      userPool: nameOf("userPool").optional().describe("Cognito user pool ID."),
    })
    .refine(({ api: _api, ...changes }) => Object.keys(changes).length > 0, NO_API_CHANGES),
  annotations: DESTROYS,
  handler: async ({ api: id, name, userPool: userPoolId, ...types }, context) => {
    const api = await apiOrThrow(context, id);
    const sent = sentFields({ ...types, userPoolId });
    const update = Object.keys(sent).length
      ? await authorizationUpdate(context, api, sent)
      : baseUpdate(api);
    await context.services.appsync.updateApi({ ...update, ...(name && { name }) });

    return ok({ api: id }, apiUrl(context, id, API_TABS.settings));
  },
});

const deleteApi = defineTool({
  name: "appsync_delete_api",
  description: `Deletes an API. ${DELETE_API_NOTE} The helper containers Floci started for schemas and JS code keep running.`,
  inputSchema: z.strictObject({ api: apiId }),
  annotations: DESTROYS,
  handler: async ({ api: id }, context) => {
    await apiOrThrow(context, id);
    await context.services.appsync.deleteApi(id);

    return ok({ deleted: id }, context.consoleUrl(appsyncRoutes.apis));
  },
});

/** Floci keeps the resolver of a removed field but no longer lists it, so its data source looks unused. */
async function refuseOrphans({ appsync }: Pick<Services, "appsync">, id: string, schema: string) {
  const current = readSchema((await appsync.getSchema(id)) ?? "");
  const next = readSchema(schema);
  if (!current || !next) return;

  const has = (types: typeof next, { typeName, fieldName }: Resolver) =>
    types.some(({ name, fields }) => name === typeName && fields.includes(fieldName ?? ""));
  const resolvers = await appsync.listResolvers(id, schemaTypeNames(current));
  const orphans = resolvers.filter((resolver) => has(current, resolver) && !has(next, resolver));
  if (orphans.length)
    throw new Error(
      `Delete these resolvers first with appsync_delete_resolver, or keep their fields in the schema: ${orphans.map(fieldLabel).join(", ")}.`,
    );
}

const updateSchema = defineTool({
  name: "appsync_update_schema",
  description: `Replaces the whole schema; read it first to add to it. ${SCHEMA_SAVE_NOTE} An invalid one, or one without a field that still has a resolver, is refused and the old schema stays.`,
  inputSchema: z.strictObject({
    api: apiId,
    schema: z.string().min(1).describe("The complete schema in GraphQL SDL."),
  }),
  annotations: DESTROYS,
  handler: async ({ api: id, schema }, context) => {
    await apiOrThrow(context, id);
    await refuseOrphans(context.services, id, schema);
    await context.services.appsync.saveSchema(id, schema);

    return ok({ api: id }, apiUrl(context, id));
  },
});

/** The forms ignore the fields of another type, kind or runtime, so an agent that sent one would be told its change was saved. */
function refuseFields(sent: Record<string, unknown>, fields: readonly string[], what: string) {
  const field = fields.find((name) => sent[name] !== undefined);
  if (field) throw new Error(`${field} is for ${what} only.`);
}

/** Floci looks the data source up only for a new resolver or function, so an edit could point at one that doesn't exist. */
function refuseMissing(dataSources: readonly DataSource[], sent?: string) {
  if (sent && !dataSources.some(({ name }) => name === sent))
    throw new Error(`Data source ${sent} not found.`);
}

const refuseUnusedCode = (runtime: string, sent: Record<string, unknown>) =>
  runtime === RUNTIMES.js
    ? refuseFields(sent, ["request", "response"], `runtime ${RUNTIMES.vtl}`)
    : refuseFields(sent, ["code"], `runtime ${RUNTIMES.js}`);

const putResolver = defineTool({
  name: "appsync_put_resolver",
  description: `Attaches a resolver to a field of the schema, or edits the one it has: fields not sent stay as they are, code replaces the whole code. kind UNIT (default) runs one dataSource; kind PIPELINE runs functionIds in order; the kind can't change later. ${FIRST_DATA_SOURCE_NOTE} ${CODE_NOTE}`,
  inputSchema: z.strictObject({
    api: apiId,
    typeName,
    fieldName,
    kind: resolverSchema.shape.kind.optional(),
    dataSource: dataSourceName.optional().describe("For kind UNIT: data source name."),
    functionIds: z
      .array(z.string())
      .optional()
      .describe("For kind PIPELINE: function IDs in the order they run. Replaces the whole list."),
    ...codeFields,
  }),
  annotations: DESTROYS,
  handler: async ({ api: id, typeName: type, fieldName: name, ...fields }, context) => {
    const { appsync } = context.services;
    await apiOrThrow(context, id);
    const field = { typeName: type, fieldName: name };
    const [current, dataSources, functions] = await Promise.all([
      findResolver(context, id, field),
      appsync.listDataSources(id),
      appsync.listFunctions(id),
    ]);

    const { dataSource, ...rest } = fields;
    const sent = sentFields({ ...rest, dataSourceName: dataSource });
    const form = current
      ? { ...formOfResolver(current), ...sent }
      : newResolverForm(dataSources, sent);
    refuseUnusedCode(form.runtime, fields);
    if (form.kind === RESOLVER_KINDS.pipeline)
      refuseFields(fields, ["dataSource"], `kind ${RESOLVER_KINDS.unit}`);
    else refuseFields(fields, ["functionIds"], `kind ${RESOLVER_KINDS.pipeline}`);
    refuseMissing(dataSources, dataSource);

    const values = parseForm(resolverSchema, form, DATA_SOURCE_INPUT);
    const missing = fields.functionIds?.find(
      (step) => !functions.some((fn) => fn.functionId === step),
    );
    if (missing !== undefined) throw new Error(functionNotFound(missing));
    await appsync.saveResolver(id, { ...field, current, form: values });

    const isUnit = values.kind === RESOLVER_KINDS.unit;

    return ok(
      { created: !current, ...(isUnit && { dataSource: values.dataSourceName }) },
      context.consoleUrl(appsyncRoutes.resolver(id, type, name)),
    );
  },
});

const deleteResolver = defineTool({
  name: "appsync_delete_resolver",
  description: "Deletes the resolver of a field with its code.",
  inputSchema: z.strictObject({ api: apiId, typeName, fieldName }),
  annotations: DESTROYS,
  handler: async ({ api: id, ...field }, context) => {
    await apiOrThrow(context, id);
    await context.services.appsync.deleteResolver(id, field);

    return ok({ deleted: fieldLabel(field) }, apiUrl(context, id));
  },
});

const tableNameOf = (table: string) =>
  table.startsWith(ARN_PREFIX) ? table.slice(table.lastIndexOf("/") + 1) : table;

const dataSourceFields = dataSourceSchema([]).shape;

const putDataSource = defineTool({
  name: "appsync_put_data_source",
  description: `Creates a data source, or edits the one with this name: fields not sent stay as they are. The type can't change later. ${LAMBDA_INVOKE_NOTE}`,
  inputSchema: z.strictObject({
    api: apiId,
    dataSource: dataSourceName,
    type: dataSourceFields.type
      .optional()
      .describe(`Default for a new one: ${DATA_SOURCE_DEFAULTS.type}.`),
    table: nameOf("table")
      .optional()
      .describe(`For type ${DATA_SOURCE_TYPES.dynamodb}: table name or ARN.`),
    function: nameOf("function")
      .optional()
      .describe(`For type ${DATA_SOURCE_TYPES.lambda}: Lambda function name or ARN.`),
    description: dataSourceFields.description.optional(),
  }),
  annotations: UPDATES,
  handler: async ({ api: id, dataSource: name, ...fields }, context) => {
    const { appsync, dynamodb } = context.services;
    await apiOrThrow(context, id);
    const current = (await appsync.listDataSources(id)).find(
      (candidate) => candidate.name === name,
    );

    const base = current ? formOfDataSource(current) : DATA_SOURCE_DEFAULTS;
    const { table, function: target, ...sent } = fields;
    const type = sent.type ?? base.type;
    if (type !== DATA_SOURCE_TYPES.dynamodb)
      refuseFields(fields, ["table"], `type ${DATA_SOURCE_TYPES.dynamodb}`);
    if (type !== DATA_SOURCE_TYPES.lambda)
      refuseFields(fields, ["function"], `type ${DATA_SOURCE_TYPES.lambda}`);

    const values = parseForm(
      dataSourceSchema([]),
      {
        ...base,
        ...sentFields(sent),
        name,
        ...(table && { tableName: tableNameOf(table) }),
        ...(target && { functionArn: await toArn(context.services, "lambda", target) }),
      },
      { name: "dataSource", tableName: "table", functionArn: "function" },
    );
    if (table) await dynamodb.getTable(values.tableName);
    await appsync.saveDataSource(id, { ...values, current });

    return ok({ created: !current }, apiUrl(context, id, API_TABS.dataSources));
  },
});

const deleteDataSource = defineTool({
  name: "appsync_delete_data_source",
  description:
    "Deletes a data source. One still used by a resolver or function is refused: change or delete those first. The table or function behind it stays.",
  inputSchema: z.strictObject({ api: apiId, dataSource: dataSourceName }),
  annotations: DESTROYS,
  handler: async ({ api: id, dataSource }, context) => {
    await apiOrThrow(context, id);
    await context.services.appsync.deleteDataSource(id, dataSource);

    return ok({ deleted: dataSource }, apiUrl(context, id, API_TABS.dataSources));
  },
});

const functionName = functionSchema([]).shape.name.describe(
  "Function name: letters, numbers and _.",
);

const createFunction = defineTool({
  name: "appsync_create_function",
  description: `Creates a pipeline function and returns its functionId, to use in a PIPELINE resolver. ${FIRST_DATA_SOURCE_NOTE} ${CODE_NOTE}`,
  inputSchema: z.strictObject({
    api: apiId,
    name: functionName,
    dataSource: dataSourceName.optional(),
    ...codeFields,
  }),
  annotations: CREATES,
  handler: async ({ api: id, dataSource, ...fields }, context) => {
    const { appsync } = context.services;
    await apiOrThrow(context, id);
    const [dataSources, functions] = await Promise.all([
      appsync.listDataSources(id),
      appsync.listFunctions(id),
    ]);

    const form = newFunctionForm(
      dataSources,
      sentFields({ ...fields, dataSourceName: dataSource }),
    );
    refuseUnusedCode(form.runtime, fields);
    const values = parseForm(
      functionSchema(functions.map(({ name }) => name ?? "")),
      form,
      DATA_SOURCE_INPUT,
    );
    const created = await appsync.saveFunction(id, { form: values });

    return ok(
      { functionId: created, dataSource: values.dataSourceName },
      context.consoleUrl(appsyncRoutes.function(id, created)),
    );
  },
});

const updateFunction = defineTool({
  name: "appsync_update_function",
  description: `Edits a pipeline function: fields not sent stay as they are, code replaces the whole code. ${CODE_NOTE}`,
  inputSchema: z.strictObject({
    api: apiId,
    functionId,
    name: functionName.optional(),
    dataSource: dataSourceName.optional(),
    ...codeFields,
  }),
  annotations: DESTROYS,
  handler: async ({ api: id, functionId: target, dataSource, ...fields }, context) => {
    const { appsync } = context.services;
    await apiOrThrow(context, id);
    const functions = await appsync.listFunctions(id);
    const current = functions.find((fn) => fn.functionId === target);
    if (!current) throw new Error(functionNotFound(target));

    const form = {
      ...formOfFunction(current),
      ...sentFields({ ...fields, dataSourceName: dataSource }),
    };
    refuseUnusedCode(form.runtime, fields);
    if (dataSource) refuseMissing(await appsync.listDataSources(id), dataSource);
    const others = functions.filter((fn) => fn !== current).map(({ name }) => name ?? "");
    await appsync.saveFunction(id, {
      functionId: target,
      form: parseForm(functionSchema(others), form, DATA_SOURCE_INPUT),
    });

    return ok({ functionId: target }, context.consoleUrl(appsyncRoutes.function(id, target)));
  },
});

const deleteFunction = defineTool({
  name: "appsync_delete_function",
  description:
    "Deletes a pipeline function with its code. One still used by a resolver is refused: take it out of the pipeline first.",
  inputSchema: z.strictObject({ api: apiId, functionId }),
  annotations: DESTROYS,
  handler: async ({ api: id, functionId: target }, context) => {
    await apiOrThrow(context, id);
    await context.services.appsync.deleteFunction(id, target);

    return ok({ deleted: target }, apiUrl(context, id, API_TABS.functions));
  },
});

const createApiKey = defineTool({
  name: "appsync_create_api_key",
  description: "Creates an API key and returns it. Floci keeps at most 2 keys per API.",
  inputSchema: formInput(apiKeySchema, API_KEY_DEFAULTS, { api: apiId }),
  annotations: CREATES,
  handler: async ({ api: id, ...values }, context) => {
    const { appsync } = context.services;
    await apiOrThrow(context, id);
    const created = await appsync.createApiKey(id, values);
    const key = (await appsync.listApiKeys(id)).find((candidate) => candidate.id === created);

    return ok(
      withoutEmpty({ apiKey: created, expires: epochSecondsToIso(key?.expires) }),
      apiUrl(context, id, API_TABS.settings),
    );
  },
});

const deleteApiKey = defineTool({
  name: "appsync_delete_api_key",
  description: "Deletes an API key. Apps that send it get 401.",
  inputSchema: z.strictObject({ api: apiId, apiKey }),
  annotations: DESTROYS,
  handler: async ({ api: id, apiKey: key }, context) => {
    await apiOrThrow(context, id);
    await context.services.appsync.deleteApiKey(id, key);

    return ok({ deleted: key }, apiUrl(context, id, API_TABS.settings));
  },
});

export const APPSYNC_TOOLS: ToolGroup = {
  id: APPSYNC_SERVICE_ID,
  tools: [
    readApi,
    runQuery,
    createApi,
    updateApi,
    deleteApi,
    updateSchema,
    putResolver,
    deleteResolver,
    putDataSource,
    deleteDataSource,
    createFunction,
    updateFunction,
    deleteFunction,
    createApiKey,
    deleteApiKey,
  ],
};
