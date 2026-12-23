import type { Resource } from "@aws-sdk/client-api-gateway";
import { z } from "zod";
import { isCognitoMissing } from "@localconsole/core/cognito";
import {
  ACCESS_TOKEN_NOTE,
  ANY_METHOD,
  DEFAULT_KEY,
  API_FORM_DEFAULTS,
  API_TYPES,
  apiSchema,
  apigatewayRoutes,
  APIGATEWAY_SERVICE_ID,
  AUTHORIZER_TEST_NOTE,
  AUTHORIZER_TYPES,
  AUTHORIZER_TYPES_BY_API,
  authorizationValue,
  authorizerFormDefaults,
  authorizerFormOf,
  authorizerSchema,
  cognitoPoolIdOfProviderArn,
  connectionsUrl,
  describeIntegration,
  functionArnOfUri,
  GRANT_DESCRIPTION,
  HTTP_PROXY_URL_HINT,
  IAM_NOTE,
  IDENTITY_LIST_SEPARATOR,
  identityNamesOf,
  LOCAL_ISSUER_POPOVER,
  LOCKED_INTEGRATION,
  METHOD_FORM_DEFAULTS,
  METHOD_ORDER,
  methodFormOf,
  methodSchema,
  PATH_PART_HINT,
  pathParamsOf,
  resourceNotFoundMessage,
  resourceSchema,
  restInvokeUrl,
  ROOT_PATH,
  ROUTE_FORM_DEFAULTS,
  ROUTE_KEY_HINT,
  ROUTE_PATH_HINT,
  routeFormOf,
  routeSchema,
  runMethodTest,
  routeRequestOf,
  runRouteTest,
  SELECTION_EXPRESSION_REPLIES,
  STAGE_NAME_HINT,
  STAGES_DESCRIPTION,
  stageSchema,
  TWO_WAY_LOCKED,
  webSocketUrl,
  type ApiRef,
  type ApiRow,
  type ApiType,
  type AuthorizerForm,
  type AuthorizerRow,
  type RouteForm,
  type RouteRow,
  type StageRow,
} from "@localconsole/core/apigateway";
import { errorMessage, existsUnlessMissing, staticFlociNoteText } from "@localconsole/core/shared";
import { FUNCTION_TABS, lambdaRoutes } from "@localconsole/core/lambda";
import { APP_DATA_WARNING, GET_METHOD, LIST_METHOD } from "../constants.ts";
import {
  nameOf,
  onlyWith,
  pageShape,
  parseForm,
  refuseUnused,
  required,
  requiredUnlessList,
  sentFields,
  withoutEmpty,
} from "../input.ts";
import { isArn, toArn } from "../references.ts";
import { ok, page, truncateText } from "../result.ts";
import type { Services } from "../services.ts";
import { CREATES, defineTool, DESTROYS, READ_ONLY, UPDATES, type ToolGroup } from "../tool.ts";
import { agentText } from "../wording.ts";

const FUNCTION_INPUT = { functionArn: "function" };

const RESOURCES_METHOD = "resources";
const ROUTES_METHOD = "routes";
const AUTHORIZERS_METHOD = "authorizers";
const STAGES_METHOD = "stages";
const RESOURCES_WHAT = "Method resources";
const ROUTES_WHAT = "Method routes";

const FUNCTION_HTTP_ONLY = "function is for HTTP APIs only.";
const HTTP_ROUTE_FIELDS_ONLY = "HTTP APIs take method and path, or isDefault.";
const WEBSOCKET_ROUTE_FIELD_ONLY = "WebSocket APIs take routeKey.";
const NO_CHANGES = "Send at least one setting to change.";
const routeNotFound = (route: string) => `Route ${route} not found.`;
const authorizerNotFound = (authorizer: string) => `Authorizer ${authorizer} not found.`;
const methodNotOnMessage = (httpMethod: string, path: string) =>
  `Method ${httpMethod} isn't on ${path}.`;

const apiNotFound = (api: string) => `API ${api} not found.`;

const restOnly = (what: string, type: ApiType) => {
  if (type !== API_TYPES.rest) throw new Error(`${what} is for REST APIs only.`);
};

const v2Only = (what: string, type: ApiType) => {
  if (type === API_TYPES.rest) throw new Error(`${what} is for HTTP and WebSocket APIs only.`);
};

// Agents send only the API ID: version (v1 or v2) and type come from the list, so they
// never need to know either
async function apiOf({ apigateway }: Pick<Services, "apigateway">, api: string) {
  const { rows } = await apigateway.listApis();
  const found = rows.find((row) => row.id === api);
  if (!found) throw new Error(apiNotFound(api));

  return { ref: { version: found.version, apiId: found.id }, type: found.type };
}

// The field names the integration: "point this route at my function" must not need integration too
const integrationOf = ({ function: target, url }: { function?: string; url?: string }) => {
  if (target && url) throw new Error("Send function or url, not both.");
  if (target) return { integration: "lambda" as const };
  return url ? { integration: "http" as const } : {};
};

const TARGET_OF_INTEGRATION = { function: ["lambda"], url: ["http"] };

// An integration the console can't edit (IaC) is kept: asking to change its target would otherwise
// be dropped without a word
const refuseRetarget = (
  integration: string,
  {
    function: target,
    integration: kind,
    url,
  }: { function?: string; integration?: string; url?: string },
) => {
  if (integration === "other" && (target !== undefined || kind || url !== undefined))
    throw new Error(LOCKED_INTEGRATION);
};

const integrationBody = (type?: string, uri?: string) => {
  if (!type) return {};

  const view = describeIntegration(type, uri);

  return {
    integration: view.kind,
    function: view.kind === "lambda" ? functionArnOfUri(uri) : undefined,
    url: view.kind === "http" ? view.url : undefined,
  };
};

const apiView = ({ id, name, type, created }: ApiRow) =>
  withoutEmpty({ api: id, name, type, createdAt: created?.toISOString() });

const resourceView = ({ id, path, resourceMethods = {} }: Resource) =>
  withoutEmpty({
    resource: id,
    path,
    methods: Object.values(resourceMethods).map((method) =>
      withoutEmpty({
        httpMethod: method.httpMethod,
        ...integrationBody(method.methodIntegration?.type, method.methodIntegration?.uri),
        authorization: authorizationValue(method.authorizerId, method.authorizationType),
      }),
    ),
  });

const routeView = (apiType: ApiType, route: RouteRow) =>
  withoutEmpty({
    route: route.id,
    routeKey: route.key,
    ...integrationBody(route.integrationType, route.integrationUri),
    authorization: authorizationValue(route.authorizerId, route.authorizationType),
    twoWay: apiType === API_TYPES.websocket ? route.twoWay : undefined,
  });

const authorizerView = (authorizer: AuthorizerRow) => {
  const { kind, names } = identityNamesOf(authorizer.identitySource);
  const poolId = cognitoPoolIdOfProviderArn(authorizer.providerArns?.[0] ?? "");

  return withoutEmpty({
    authorizer: authorizer.id,
    name: authorizer.name,
    type: authorizer.type,
    function: functionArnOfUri(authorizer.target),
    userPool: poolId,
    issuer: authorizer.issuer,
    audience: authorizer.audience,
    identityKind: kind,
    identityNames: names,
  });
};

const stageView = (
  { region, flociPublicUrl, flociUrl }: Pick<Services, "region" | "flociPublicUrl" | "flociUrl">,
  { apiId }: ApiRef,
  type: ApiType,
  stage: StageRow,
) =>
  withoutEmpty({
    stage: stage.name,
    deploymentId: stage.deploymentId,
    updatedAt: stage.updated?.toISOString(),
    ...(type === API_TYPES.websocket
      ? {
          webSocketUrl: webSocketUrl(flociPublicUrl, region, apiId, stage.name),
          connectionsUrl: connectionsUrl(flociPublicUrl, apiId, stage.name),
        }
      : {
          invokeUrl: restInvokeUrl(flociPublicUrl, apiId, stage.name),
          composeInvokeUrl: restInvokeUrl(flociUrl, apiId, stage.name),
        }),
  });

const readApi = defineTool({
  name: "apigateway_read_api",
  description: `Reads API Gateway. method list: REST, HTTP and WebSocket APIs; get: one API; resources: the resources of a REST API with their methods and integrations; routes: the routes of an HTTP or WebSocket API; authorizers: the authorizers; stages: the stages with their invoke URLs. authorization is NONE, AWS_IAM or an authorizer ID. ${STAGES_DESCRIPTION}`,
  inputSchema: z
    .strictObject({
      method: z.enum([
        LIST_METHOD,
        GET_METHOD,
        RESOURCES_METHOD,
        ROUTES_METHOD,
        AUTHORIZERS_METHOD,
        STAGES_METHOD,
      ]),
      api: nameOf("api").optional().describe("API ID. Required unless method is list."),
      ...pageShape,
    })
    .superRefine(requiredUnlessList("api")),
  annotations: READ_ONLY,
  handler: async ({ method, api, limit, nextToken }, { services, consoleUrl }) => {
    const { apigateway } = services;
    if (method === LIST_METHOD) {
      const { rows, failures } = await apigateway.listApis();
      const { items, ...rest } = page(rows, limit, nextToken);

      return ok(
        withoutEmpty({
          ...rest,
          items: items.map(apiView),
          failures: failures.map(({ family, error }) => `${family}: ${errorMessage(error)}`),
        }),
        consoleUrl(apigatewayRoutes.apis),
      );
    }

    const { ref, type } = await apiOf(services, required(api, "api"));
    const url = consoleUrl(apigatewayRoutes.api(ref.version, ref.apiId));

    if (method === GET_METHOD) {
      const detail = await apigateway.getApi(ref);

      return ok(
        withoutEmpty({
          api: ref.apiId,
          name: detail.name,
          description: detail.description,
          type: detail.type,
          createdAt: detail.created?.toISOString(),
          routeSelection: detail.routeSelection,
        }),
        url,
      );
    }

    if (method === RESOURCES_METHOD) {
      restOnly(RESOURCES_WHAT, type);
      const { items, ...rest } = page(await apigateway.listResources(ref.apiId), limit, nextToken);

      return ok({ ...rest, items: items.map(resourceView) }, url);
    }

    if (method === ROUTES_METHOD) {
      v2Only(ROUTES_WHAT, type);
      const { items, ...rest } = page(await apigateway.listRoutes(ref.apiId), limit, nextToken);

      return ok({ ...rest, items: items.map((route) => routeView(type, route)) }, url);
    }

    if (method === AUTHORIZERS_METHOD) {
      const { items, ...rest } = page(await apigateway.listAuthorizers(ref), limit, nextToken);

      return ok({ ...rest, items: items.map(authorizerView) }, url);
    }

    const { items, ...rest } = page(await apigateway.listStages(ref), limit, nextToken);

    return ok({ ...rest, items: items.map((stage) => stageView(services, ref, type, stage)) }, url);
  },
});

const api = nameOf("api").describe("API ID, from apigateway_read_api method list.");
const resource = nameOf("resource").describe(
  "Resource ID, from apigateway_read_api method resources.",
);
const httpMethod = nameOf("httpMethod").describe(
  "GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS or ANY.",
);
const stage = nameOf("stage").describe(STAGE_NAME_HINT);
const route = nameOf("route").describe("Route ID.");
const authorizer = nameOf("authorizer").describe("Authorizer ID.");
const functionName = z.string().trim().optional().describe("Lambda function name or ARN.");
const grant = z.boolean().optional().describe(GRANT_DESCRIPTION);

const refuseRouteSelection = (type: string, routeSelection?: string) => {
  if (routeSelection !== undefined && type !== API_TYPES.websocket)
    throw new Error("routeSelection is for WebSocket APIs only.");
};

const createApi = defineTool({
  name: "apigateway_create_api",
  description:
    "Creates an API. An HTTP API created with function gets a $default route to it and a $default stage that is already live. A WebSocket API needs routeSelection (default $request.body.action).",
  inputSchema: z.strictObject({
    type: z
      .enum(API_TYPES)
      .optional()
      .describe(`REST, HTTP or WebSocket. Default ${API_FORM_DEFAULTS.type}.`),
    name: nameOf("name"),
    description: z.string().optional(),
    function: functionName.describe("HTTP only: Lambda function name or ARN to quick-create from."),
    grant,
    routeSelection: z.string().optional().describe("WebSocket route selection expression."),
  }),
  annotations: CREATES,
  handler: async ({ function: target, ...changes }, { services, consoleUrl }) => {
    if (target && (changes.type ?? API_FORM_DEFAULTS.type) !== API_TYPES.http)
      throw new Error(FUNCTION_HTTP_ONLY);
    refuseRouteSelection(changes.type ?? API_FORM_DEFAULTS.type, changes.routeSelection);

    const values = parseForm(
      apiSchema,
      {
        ...API_FORM_DEFAULTS,
        ...sentFields(changes),
        ...(target && { functionArn: await toArn(services, "lambda", target) }),
      },
      FUNCTION_INPUT,
    );
    const { api: created, failures } = await services.apigateway.createApi(values);

    return ok(
      withoutEmpty({ api: created.apiId, type: values.type, failures }),
      consoleUrl(apigatewayRoutes.api(created.version, created.apiId)),
    );
  },
});

const updateApi = defineTool({
  name: "apigateway_update_api",
  description: "Edits an API: fields not sent stay as they are.",
  inputSchema: z.strictObject({
    api,
    name: nameOf("name").optional(),
    description: z.string().optional(),
    routeSelection: z.string().optional().describe("WebSocket route selection expression."),
  }),
  annotations: UPDATES,
  handler: async ({ api: id, ...changes }, { services, consoleUrl }) => {
    const sent = sentFields(changes);
    if (!Object.keys(sent).length) throw new Error(NO_CHANGES);

    const { ref, type } = await apiOf(services, id);
    const detail = await services.apigateway.getApi(ref);
    refuseRouteSelection(type, sent.routeSelection);
    const values = apiSchema.parse({
      ...API_FORM_DEFAULTS,
      type,
      name: detail.name,
      description: detail.description ?? "",
      routeSelection: detail.routeSelection ?? "",
      ...sent,
    });
    await services.apigateway.updateApi(ref, values);

    return ok({ api: id, name: values.name }, consoleUrl(apigatewayRoutes.api(ref.version, id)));
  },
});

const deleteApi = defineTool({
  name: "apigateway_delete_api",
  description: "Deletes an API with its resources, routes, authorizers and stages.",
  inputSchema: z.strictObject({ api }),
  annotations: DESTROYS,
  handler: async ({ api: id }, { services, consoleUrl }) => {
    const { ref } = await apiOf(services, id);
    await services.apigateway.deleteApi(ref);

    return ok({ deleted: id }, consoleUrl(apigatewayRoutes.apis));
  },
});

const createResource = defineTool({
  name: "apigateway_create_resource",
  description: "Creates a resource of a REST API under parent (default: the root /).",
  inputSchema: z.strictObject({
    api,
    parent: nameOf("parent").optional().describe("Parent resource ID. Default: the root /."),
    pathPart: z.string().describe(PATH_PART_HINT),
  }),
  annotations: CREATES,
  handler: async ({ api: id, parent, pathPart }, { services, consoleUrl }) => {
    const { ref, type } = await apiOf(services, id);
    restOnly("apigateway_create_resource", type);
    const resources = await services.apigateway.listResources(id);
    const parentId = parent ?? resources.find((item) => item.path === ROOT_PATH)?.id;
    if (!parentId) throw new Error(resourceNotFoundMessage(ROOT_PATH));

    const siblings = resources
      .filter((item) => item.parentId === parentId)
      .map((item) => item.pathPart ?? "");
    const values = resourceSchema(siblings).parse({ pathPart });
    const created = await services.apigateway.createResource(id, parentId, values.pathPart);

    return ok(
      { resource: created.id, path: created.path },
      consoleUrl(apigatewayRoutes.api(ref.version, id)),
    );
  },
});

const deleteResource = defineTool({
  name: "apigateway_delete_resource",
  description:
    "Deletes a resource of a REST API. Only a resource without child resources can be deleted.",
  inputSchema: z.strictObject({ api, resource }),
  annotations: DESTROYS,
  handler: async ({ api: id, resource: resourceId }, { services, consoleUrl }) => {
    const { ref, type } = await apiOf(services, id);
    restOnly("apigateway_delete_resource", type);
    await services.apigateway.deleteResource(id, resourceId);

    return ok({ deleted: resourceId }, consoleUrl(apigatewayRoutes.api(ref.version, id)));
  },
});

const putMethod = defineTool({
  name: "apigateway_put_method",
  description: `Creates a method on a REST API resource, or edits it when it exists: fields not sent stay as they are. A method whose integration is not Lambda or HTTP proxy keeps it. ${LOCKED_INTEGRATION}`,
  inputSchema: z
    .strictObject({
      api,
      resource,
      httpMethod,
      integration: z.enum(["lambda", "http"]).optional(),
      function: functionName,
      grant,
      url: z.string().optional().describe(HTTP_PROXY_URL_HINT),
      authorization: z
        .string()
        .optional()
        .describe("NONE, AWS_IAM or an authorizer ID from apigateway_read_api method authorizers."),
    })
    .superRefine(onlyWith("integration", TARGET_OF_INTEGRATION)),
  annotations: UPDATES,
  handler: async (
    { api: id, resource: resourceId, httpMethod: method, function: target, ...changes },
    { services, consoleUrl },
  ) => {
    const { ref, type } = await apiOf(services, id);
    restOnly("apigateway_put_method", type);
    const found = await services.apigateway.getResource(id, resourceId);
    const existing = found.resourceMethods?.[method];
    const sent = sentFields(changes);
    const form = existing
      ? methodFormOf(existing)
      : { ...METHOD_FORM_DEFAULTS, httpMethod: method };
    refuseRetarget(form.integration, { function: target, ...sent });

    const values = parseForm(
      methodSchema,
      {
        ...form,
        ...integrationOf({ function: target, ...sent }),
        ...sent,
        ...(target && { functionArn: await toArn(services, "lambda", target) }),
      },
      FUNCTION_INPUT,
    );
    const { failures } = await services.apigateway.saveMethod(
      id,
      { id: found.id ?? resourceId, path: found.path ?? "" },
      values,
      existing,
    );

    return ok(
      withoutEmpty({ created: !existing, failures }),
      consoleUrl(apigatewayRoutes.api(ref.version, id)),
    );
  },
});

const deleteMethod = defineTool({
  name: "apigateway_delete_method",
  description: "Deletes a method of a REST API resource.",
  inputSchema: z.strictObject({ api, resource, httpMethod }),
  annotations: DESTROYS,
  handler: async (
    { api: id, resource: resourceId, httpMethod: method },
    { services, consoleUrl },
  ) => {
    const { ref, type } = await apiOf(services, id);
    restOnly("apigateway_delete_method", type);
    await services.apigateway.deleteMethod(id, resourceId, method);

    return ok({ deleted: method }, consoleUrl(apigatewayRoutes.api(ref.version, id)));
  },
});

const routeFields = {
  method: z
    .string()
    .optional()
    .describe("HTTP API: GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS or ANY."),
  path: z.string().optional().describe(`HTTP API: ${ROUTE_PATH_HINT}`),
  isDefault: z
    .boolean()
    .optional()
    .describe("HTTP API: the $default route, for any other request."),
  routeKey: z.string().optional().describe(`WebSocket API: ${ROUTE_KEY_HINT}`),
  integration: z
    .enum(["lambda", "http"])
    .optional()
    .describe("lambda or http (HTTP proxy, HTTP APIs only)."),
  function: functionName,
  grant,
  url: z.string().optional().describe("HTTP proxy URL."),
  authorization: z
    .string()
    .optional()
    .describe(
      "NONE, AWS_IAM or an authorizer ID from apigateway_read_api method authorizers. A WebSocket API takes an authorizer only on $connect.",
    ),
  twoWay: z
    .boolean()
    .optional()
    .describe(
      "WebSocket: send the function's response to the client. Default true, and it can't be turned off later. Ignored on $connect and $disconnect.",
    ),
};

type RouteChanges = Partial<z.infer<z.ZodObject<typeof routeFields>>>;

async function routeValues(
  services: Services,
  type: ApiType,
  existingKeys: string[],
  form: RouteForm,
  { function: target, ...changes }: RouteChanges,
) {
  const sent = sentFields(changes);
  if (type === API_TYPES.http && sent.routeKey !== undefined)
    throw new Error(HTTP_ROUTE_FIELDS_ONLY);
  if (type === API_TYPES.http && sent.twoWay) throw new Error("twoWay is for WebSocket APIs only.");

  if (
    type === API_TYPES.websocket &&
    (sent.method !== undefined || sent.path !== undefined || sent.isDefault !== undefined)
  )
    throw new Error(WEBSOCKET_ROUTE_FIELD_ONLY);

  refuseRetarget(form.integration, { function: target, ...sent });

  const hasPath = sent.method !== undefined || sent.path !== undefined;
  if (hasPath && sent.isDefault)
    throw new Error("$default takes every request: send isDefault, or method and path.");

  return parseForm(
    routeSchema(type, existingKeys),
    {
      ...form,
      ...(hasPath && { isDefault: false }),
      ...integrationOf({ function: target, ...sent }),
      ...sent,
      ...(target && { functionArn: await toArn(services, "lambda", target) }),
    },
    FUNCTION_INPUT,
  );
}

const createRoute = defineTool({
  name: "apigateway_create_route",
  description: `Creates a route of an HTTP or WebSocket API. HTTP: method and path, or isDefault for $default. WebSocket: routeKey. Without integration the route calls function. ${SELECTION_EXPRESSION_REPLIES}`,
  inputSchema: z
    .strictObject({ api, ...routeFields })
    .superRefine(onlyWith("integration", TARGET_OF_INTEGRATION)),
  annotations: CREATES,
  handler: async ({ api: id, ...changes }, { services, consoleUrl }) => {
    const { ref, type } = await apiOf(services, id);
    v2Only("apigateway_create_route", type);
    const existing = (await services.apigateway.listRoutes(id)).map((row) => row.key);
    const values = await routeValues(services, type, existing, ROUTE_FORM_DEFAULTS, changes);
    const { routeId, failures } = await services.apigateway.createRoute(id, type, values);

    return ok(
      withoutEmpty({ route: routeId, routeKey: values.routeKey, failures }),
      consoleUrl(apigatewayRoutes.api(ref.version, id)),
    );
  },
});

const updateRoute = defineTool({
  name: "apigateway_update_route",
  description: `Edits a route of an HTTP or WebSocket API: fields not sent stay as they are, the integration included. ${agentText(TWO_WAY_LOCKED)} ${SELECTION_EXPRESSION_REPLIES}`,
  inputSchema: z
    .strictObject({
      api,
      route,
      ...routeFields,
    })
    .superRefine(onlyWith("integration", TARGET_OF_INTEGRATION)),
  annotations: UPDATES,
  handler: async ({ api: id, route: routeId, ...changes }, { services, consoleUrl }) => {
    if (!Object.keys(sentFields(changes)).length) throw new Error(NO_CHANGES);

    const { ref, type } = await apiOf(services, id);
    v2Only("apigateway_update_route", type);
    const routes = await services.apigateway.listRoutes(id);
    const current = routes.find((row) => row.id === routeId);
    if (!current) throw new Error(routeNotFound(routeId));

    const others = routes.filter((row) => row.id !== routeId).map((row) => row.key);
    const values = await routeValues(services, type, others, routeFormOf(type, current), changes);
    const { failures } = await services.apigateway.updateRoute(id, type, current, values);

    return ok(
      withoutEmpty({ route: routeId, routeKey: values.routeKey, failures }),
      consoleUrl(apigatewayRoutes.api(ref.version, id)),
    );
  },
});

const deleteRoute = defineTool({
  name: "apigateway_delete_route",
  description:
    "Deletes a route of an HTTP or WebSocket API, and its integration when no route uses it.",
  inputSchema: z.strictObject({ api, route }),
  annotations: DESTROYS,
  handler: async ({ api: id, route: routeId }, { services, consoleUrl }) => {
    const { ref, type } = await apiOf(services, id);
    v2Only("apigateway_delete_route", type);
    await services.apigateway.deleteRoute(id, routeId);

    return ok({ deleted: routeId }, consoleUrl(apigatewayRoutes.api(ref.version, id)));
  },
});

const authorizerTypesText = Object.entries(AUTHORIZER_TYPES_BY_API)
  .map(([apiType, types]) => `${apiType}: ${types.join(", ")}`)
  .join("; ");

const authorizerFields = {
  name: nameOf("name").optional(),
  type: z
    .enum(AUTHORIZER_TYPES)
    .optional()
    .describe(`By API type, ${authorizerTypesText}. Can't change after creation.`),
  function: functionName.describe("TOKEN and REQUEST: Lambda function name or ARN."),
  grant,
  userPool: z
    .string()
    .trim()
    .optional()
    .describe("COGNITO_USER_POOLS: user pool ID or ARN (names are not unique)."),
  issuer: z.string().optional().describe("JWT: issuer URL."),
  audience: z
    .array(z.string())
    .optional()
    .describe("JWT: audiences. Sending it replaces them all."),
  identityKind: z.enum(["header", "querystring"]).optional().describe("Where the token is read."),
  identityNames: z
    .array(z.string())
    .optional()
    .describe(
      "Header or query string names, for example Authorization. Sending it replaces them all.",
    ),
};

type AuthorizerChanges = Partial<z.infer<z.ZodObject<typeof authorizerFields>>>;

const poolIdOf = (pool: string) => (isArn(pool) ? cognitoPoolIdOfProviderArn(pool) : pool);

// Floci saves an authorizer on a pool that doesn't exist, then refuses every call
async function existingPoolId({ cognito }: Services, userPool: string) {
  const id = poolIdOf(userPool);
  if (!(await existsUnlessMissing(() => cognito.getUserPool(id), isCognitoMissing)))
    throw new Error(`User pool ${userPool} not found: send its ID or ARN.`);
  return id;
}

const FIELDS_OF_AUTHORIZER = {
  function: [AUTHORIZER_TYPES.token, AUTHORIZER_TYPES.request],
  userPool: [AUTHORIZER_TYPES.cognito],
  issuer: [AUTHORIZER_TYPES.jwt],
  audience: [AUTHORIZER_TYPES.jwt],
};

async function authorizerValues(
  services: Services,
  type: ApiType,
  existingNames: string[],
  form: AuthorizerForm,
  { function: target, userPool, audience, identityNames, ...changes }: AuthorizerChanges,
) {
  refuseUnused("type", FIELDS_OF_AUTHORIZER, {
    ...changes,
    function: target,
    userPool,
    audience,
    type: changes.type ?? form.type,
  });
  const sent = sentFields({
    ...changes,
    poolId: userPool && (await existingPoolId(services, userPool)),
    audience: audience?.join(IDENTITY_LIST_SEPARATOR),
    identityNames: identityNames?.join(IDENTITY_LIST_SEPARATOR),
  });

  return parseForm(
    authorizerSchema(existingNames, type),
    {
      ...form,
      ...sent,
      ...(target && { functionArn: await toArn(services, "lambda", target) }),
    },
    { ...FUNCTION_INPUT, poolId: "userPool" },
  );
}

const createAuthorizer = defineTool({
  name: "apigateway_create_authorizer",
  description: `Creates an authorizer. By API type, ${authorizerTypesText}. Then set authorization on a method or route to its ID. COGNITO_USER_POOLS: ${staticFlociNoteText(ACCESS_TOKEN_NOTE)} JWT: ${LOCAL_ISSUER_POPOVER}`,
  inputSchema: z.strictObject({ api, ...authorizerFields, name: nameOf("name") }),
  annotations: CREATES,
  handler: async ({ api: id, ...changes }, { services, consoleUrl }) => {
    const { ref, type } = await apiOf(services, id);
    const existing = (await services.apigateway.listAuthorizers(ref)).map((row) => row.name);
    const values = await authorizerValues(
      services,
      type,
      existing,
      authorizerFormDefaults(type),
      changes,
    );
    const { authorizerId, failures } = await services.apigateway.createAuthorizer(
      ref,
      type,
      values,
    );

    return ok(
      withoutEmpty({ authorizer: authorizerId, failures }),
      consoleUrl(apigatewayRoutes.api(ref.version, id)),
    );
  },
});

const updateAuthorizer = defineTool({
  name: "apigateway_update_authorizer",
  description:
    "Edits an authorizer: fields not sent stay as they are, but audience and identityNames replace the whole list. The type can't change; the user pool can.",
  inputSchema: z.strictObject({
    api,
    authorizer,
    ...authorizerFields,
  }),
  annotations: DESTROYS,
  handler: async ({ api: id, authorizer: authorizerId, ...changes }, { services, consoleUrl }) => {
    if (!Object.keys(sentFields(changes)).length) throw new Error(NO_CHANGES);

    const { ref, type } = await apiOf(services, id);
    const authorizers = await services.apigateway.listAuthorizers(ref);
    const current = authorizers.find((row) => row.id === authorizerId);
    if (!current) throw new Error(authorizerNotFound(authorizerId));

    const others = authorizers.filter((row) => row.id !== authorizerId).map((row) => row.name);
    const values = await authorizerValues(
      services,
      type,
      others,
      authorizerFormOf(current),
      changes,
    );
    const { failures } = await services.apigateway.updateAuthorizer(ref, type, current, values);

    return ok(
      withoutEmpty({ authorizer: authorizerId, failures }),
      consoleUrl(apigatewayRoutes.api(ref.version, id)),
    );
  },
});

const deleteAuthorizer = defineTool({
  name: "apigateway_delete_authorizer",
  description:
    "Deletes an authorizer. One still used by a method or route is refused: move them to another authorization first.",
  inputSchema: z.strictObject({ api, authorizer }),
  annotations: DESTROYS,
  handler: async ({ api: id, authorizer: authorizerId }, { services, consoleUrl }) => {
    const { ref } = await apiOf(services, id);
    await services.apigateway.deleteAuthorizer(ref, authorizerId);

    return ok({ deleted: authorizerId }, consoleUrl(apigatewayRoutes.api(ref.version, id)));
  },
});

const createStage = defineTool({
  name: "apigateway_create_stage",
  description: `Creates a stage. HTTP APIs deploy automatically. ${STAGES_DESCRIPTION}`,
  inputSchema: z.strictObject({ api, stage }),
  annotations: CREATES,
  handler: async ({ api: id, stage: name }, { services, consoleUrl }) => {
    const { ref, type } = await apiOf(services, id);
    const existing = (await services.apigateway.listStages(ref)).map((row) => row.name);
    const values = parseForm(stageSchema(type, existing), { name }, { name: "stage" });
    await services.apigateway.createStage(ref, values.name, type === API_TYPES.http);

    return ok(
      stageView(services, ref, type, { name: values.name }),
      consoleUrl(apigatewayRoutes.api(ref.version, id)),
    );
  },
});

const deleteStage = defineTool({
  name: "apigateway_delete_stage",
  description: "Deletes a stage.",
  inputSchema: z.strictObject({ api, stage }),
  annotations: DESTROYS,
  handler: async ({ api: id, stage: name }, { services, consoleUrl }) => {
    const { ref } = await apiOf(services, id);
    await services.apigateway.deleteStage(ref, name);

    return ok({ deleted: name }, consoleUrl(apigatewayRoutes.api(ref.version, id)));
  },
});

const stringMap = z.record(z.string(), z.string());

const ROUTE_AUTHORIZER_TEST_NOTE =
  "A route with an authorizer answers 401 unless headers carry Authorization.";
const TEST_WEBSOCKET = "apigateway_test_method works on REST and HTTP APIs, not WebSocket APIs.";
const TEST_ROUTE_ON_REST = "route is for HTTP APIs: for a REST API send resource and httpMethod.";
const TEST_METHOD_ON_HTTP =
  "resource and httpMethod are for REST APIs: for an HTTP API send route.";
const TEST_NEEDS_ROUTE = "Send route (route ID or key, like GET /orders/{id}) for an HTTP API.";
const TEST_NEEDS_METHOD = "Send resource and httpMethod for a REST API.";
const TEST_PATH_ONLY_DEFAULT =
  "path is for the $default route of an HTTP API: send pathParams for the {name} parts of a path.";
const requestMethodUnused = (declared: string) =>
  `requestMethod is for an ANY method or route, or $default: this one always sends ${declared}.`;

// Only an ANY method or route sends requestMethod; only $default sends path
function refuseUnusedTestInputs(declared: string, path?: string, requestMethod?: string) {
  if (path !== undefined) throw new Error(TEST_PATH_ONLY_DEFAULT);
  if (requestMethod !== undefined && declared !== ANY_METHOD)
    throw new Error(requestMethodUnused(declared));
}

const TEST_ROUTE_NOT_FOUND_HINT = "Get route IDs and keys from apigateway_read_api method routes.";

const refuseMissingPathParams = (template: string, pathParams?: Record<string, string>) => {
  const missing = pathParamsOf(template).filter(({ name }) => !pathParams?.[name]);
  if (missing.length)
    throw new Error(`Send pathParams for: ${missing.map(({ name }) => name).join(", ")}.`);
};

const testMethod = defineTool({
  name: "apigateway_test_method",
  description: `Calls a method of a REST API through its first stage, or a route of an HTTP API through $default, and returns the response. A 4xx or 5xx response is a result, not an error. It calls the real integration, so the function behind it may write data. ${AUTHORIZER_TEST_NOTE} ${ROUTE_AUTHORIZER_TEST_NOTE} ${IAM_NOTE} ${APP_DATA_WARNING}`,
  inputSchema: z.strictObject({
    api,
    resource: resource.optional(),
    httpMethod: httpMethod.describe("A method declared on the resource.").optional(),
    route: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe("Route ID or route key, like GET /orders/{id} or $default. HTTP APIs only."),
    requestMethod: z
      .enum(METHOD_ORDER.filter((method) => method !== ANY_METHOD))
      .optional()
      .describe(
        "The method to send when httpMethod or the route is ANY, or the route is $default. Default GET.",
      ),
    path: z.string().optional().describe("Path to call for a $default route, like /orders/42."),
    pathParams: stringMap.optional().describe("Values for the {name} parts of the path."),
    query: z.string().optional().describe("Query string, for example a=1&b=2."),
    headers: stringMap.optional(),
    body: z.string().optional().describe("Request body, sent unless the method is GET or HEAD."),
  }),
  annotations: CREATES,
  handler: async (
    {
      api: id,
      resource: resourceId,
      httpMethod: method,
      route: routeRef,
      path,
      headers,
      ...request
    },
    { services, consoleUrl },
  ) => {
    const { ref, type } = await apiOf(services, id);
    if (type === API_TYPES.websocket) throw new Error(TEST_WEBSOCKET);
    const sent = { ...request, headers: headers && Object.entries(headers) };

    let result;
    if (type === API_TYPES.rest) {
      if (routeRef !== undefined) throw new Error(TEST_ROUTE_ON_REST);
      if (resourceId === undefined || method === undefined) throw new Error(TEST_NEEDS_METHOD);
      const found = await services.apigateway.getResource(id, resourceId);
      const declared = found.resourceMethods?.[method];
      const resourcePath = found.path ?? "";
      if (!declared) throw new Error(methodNotOnMessage(method, resourcePath));
      refuseUnusedTestInputs(method, path, request.requestMethod);
      refuseMissingPathParams(resourcePath, request.pathParams);
      result = await runMethodTest(
        {
          ...sent,
          base: services.flociUrl,
          apiId: id,
          stages: await services.apigateway.listStages(ref),
          resourcePath,
          method: declared,
        },
        fetch,
      );
    } else {
      if (resourceId !== undefined || method !== undefined) throw new Error(TEST_METHOD_ON_HTTP);
      if (routeRef === undefined) throw new Error(TEST_NEEDS_ROUTE);
      const routes = await services.apigateway.listRoutes(id);
      const route =
        routes.find((row) => row.id === routeRef) ?? routes.find((row) => row.key === routeRef);
      if (!route) throw new Error(`${routeNotFound(routeRef)} ${TEST_ROUTE_NOT_FOUND_HINT}`);
      if (route.key !== DEFAULT_KEY)
        refuseUnusedTestInputs(routeRequestOf(route.key).declared, path, request.requestMethod);
      refuseMissingPathParams(route.key, request.pathParams);
      result = await runRouteTest(services.flociUrl, id, route, { ...sent, path }, fetch);
    }
    const body = truncateText(result.body);
    const { functionName: lambdaName, ...rest } = result;

    return ok(
      withoutEmpty({
        ...rest,
        body: body.text,
        ...(body.truncated && { truncated: true }),
        headers: Object.fromEntries(result.headers),
        logsUrl: lambdaName && consoleUrl(lambdaRoutes.function(lambdaName, FUNCTION_TABS.monitor)),
      }),
      consoleUrl(apigatewayRoutes.api(ref.version, id)),
    );
  },
});

export const APIGATEWAY_TOOLS: ToolGroup = {
  id: APIGATEWAY_SERVICE_ID,
  tools: [
    readApi,
    createApi,
    updateApi,
    deleteApi,
    createResource,
    deleteResource,
    putMethod,
    deleteMethod,
    createRoute,
    updateRoute,
    deleteRoute,
    createAuthorizer,
    updateAuthorizer,
    deleteAuthorizer,
    createStage,
    deleteStage,
    testMethod,
  ],
};
