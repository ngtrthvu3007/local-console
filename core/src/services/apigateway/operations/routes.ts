import {
  AuthorizationType,
  CreateIntegrationCommand,
  CreateRouteCommand,
  CreateRouteResponseCommand,
  DeleteIntegrationCommand,
  DeleteRouteCommand,
  GetIntegrationCommand,
  GetRouteCommand,
  UpdateIntegrationCommand,
  UpdateRouteCommand,
  type ApiGatewayV2Client,
} from "@aws-sdk/client-apigatewayv2";
import { API_TYPES, type ApiType } from "#services/apigateway/apis.ts";
import type { Authorization } from "#services/apigateway/authorizers.ts";
import {
  ANY_METHOD,
  AUTH_NONE,
  CONNECT_ONLY_AUTHORIZER,
  CONNECT_ROUTE,
  DEFAULT_KEY,
  INTEGRATION_TYPES,
  ONE_WAY_ROUTES,
  PAYLOAD_FORMAT_VERSIONS,
  TWO_WAY_LOCKED,
} from "#services/apigateway/constants.ts";
import { functionArnOfUri } from "#services/apigateway/integration.ts";
import { API_VERSIONS } from "#services/apigateway/paths.ts";
import {
  integrationIdOf,
  integrationTarget,
  type RouteRow,
} from "#services/apigateway/routeRows.ts";
import type { RouteValues } from "#services/apigateway/schemas.ts";
import { getRoutes } from "./apiDetail.ts";
import type { ApiGatewayClients } from "./apis.ts";
import { authorizationFor } from "./authorizers.ts";

const ROUTE_AUTHORIZATION_TYPES: readonly AuthorizationType[] = Object.values(AuthorizationType);
const routeAuthorization = ({ authorizationType, authorizerId }: Authorization) => ({
  AuthorizationType: ROUTE_AUTHORIZATION_TYPES.find((type) => type === authorizationType),
  AuthorizerId: authorizerId,
});

type Target = Pick<RouteValues, "integration" | "functionArn" | "url">;

// HTTP proxy uses payload 1.0, HTTP API Lambda uses 2.0; WebSocket has a single format
function integrationOf(apiType: ApiType, values: Target) {
  if (values.integration === "http") {
    return {
      IntegrationType: INTEGRATION_TYPES.httpProxy,
      IntegrationUri: values.url,
      IntegrationMethod: ANY_METHOD,
      PayloadFormatVersion: PAYLOAD_FORMAT_VERSIONS.v1,
    };
  }
  return {
    IntegrationType: INTEGRATION_TYPES.awsProxy,
    IntegrationUri: values.functionArn,
    PayloadFormatVersion: apiType === API_TYPES.http ? PAYLOAD_FORMAT_VERSIONS.v2 : undefined,
  };
}

async function createIntegration(
  v2: ApiGatewayV2Client,
  apiId: string,
  apiType: ApiType,
  values: Target,
) {
  const { IntegrationId = "" } = await v2.send(
    new CreateIntegrationCommand({ ApiId: apiId, ...integrationOf(apiType, values) }),
  );
  return IntegrationId;
}

const isTwoWay = (apiType: ApiType, values: RouteValues) =>
  apiType === API_TYPES.websocket && values.twoWay && !ONE_WAY_ROUTES.includes(values.routeKey);

/** WebSocket authorizers attach only to $connect (AWS rule); Floci would accept them elsewhere. */
function routeAuthorizationOf(
  clients: ApiGatewayClients,
  apiId: string,
  apiType: ApiType,
  values: RouteValues,
) {
  const onlyConnect = apiType === API_TYPES.websocket && values.routeKey !== CONNECT_ROUTE;
  if (onlyConnect && values.authorization !== AUTH_NONE) {
    throw new Error(CONNECT_ONLY_AUTHORIZER);
  }
  return authorizationFor(clients, { version: API_VERSIONS.v2, apiId }, values.authorization);
}

const addRouteResponse = (v2: ApiGatewayV2Client, apiId: string, routeId: string) =>
  v2.send(
    new CreateRouteResponseCommand({
      ApiId: apiId,
      RouteId: routeId,
      RouteResponseKey: DEFAULT_KEY,
    }),
  );

export async function createRoute(
  clients: ApiGatewayClients,
  apiId: string,
  apiType: ApiType,
  values: RouteValues,
) {
  const { v2 } = clients;
  const authorization = await routeAuthorizationOf(clients, apiId, apiType, values);
  const integrationId = await createIntegration(v2, apiId, apiType, values);
  const twoWay = isTwoWay(apiType, values);
  const route = await v2
    .send(
      new CreateRouteCommand({
        ApiId: apiId,
        RouteKey: values.routeKey,
        Target: integrationTarget(integrationId),
        ...routeAuthorization(authorization),
        RouteResponseSelectionExpression: twoWay ? DEFAULT_KEY : undefined,
      }),
    )
    .catch(async (error: unknown) => {
      // Without a route the new integration would be invisible garbage; the original error is still thrown
      await v2
        .send(new DeleteIntegrationCommand({ ApiId: apiId, IntegrationId: integrationId }))
        .catch(() => {});
      throw error;
    });
  const { RouteId = "" } = route;
  if (twoWay) await addRouteResponse(v2, apiId, RouteId);
  return RouteId;
}

// Edit the integration in place only if no other route uses it; otherwise create a new one
async function retarget(
  clients: ApiGatewayClients,
  apiId: string,
  apiType: ApiType,
  routeId: string,
  currentTarget: string | undefined,
  values: Target,
) {
  const { v2 } = clients;
  const integrationId = integrationIdOf(currentTarget);
  if (!integrationId) return integrationTarget(await createIntegration(v2, apiId, apiType, values));

  const [current, routes] = await Promise.all([
    v2.send(new GetIntegrationCommand({ ApiId: apiId, IntegrationId: integrationId })),
    getRoutes(clients, apiId),
  ]);
  const wanted = integrationOf(apiType, values);
  const sameType = current.IntegrationType === wanted.IntegrationType;
  // IaC often points to Lambda via the invocation URI; the same function counts as unchanged
  const currentUri = functionArnOfUri(current.IntegrationUri) ?? current.IntegrationUri;
  if (sameType && currentUri === wanted.IntegrationUri) return currentTarget;

  const shared = routes.some(
    (route) => route.RouteId !== routeId && route.Target === currentTarget,
  );
  if (shared) return integrationTarget(await createIntegration(v2, apiId, apiType, values));

  // Same kind keeps the payload format IaC set; only a kind change (Lambda <-> HTTP proxy) needs a new one
  const { PayloadFormatVersion, ...destination } = wanted;
  await v2.send(
    new UpdateIntegrationCommand({
      ApiId: apiId,
      IntegrationId: integrationId,
      ...destination,
      ...(sameType
        ? { IntegrationMethod: current.IntegrationMethod ?? destination.IntegrationMethod }
        : { PayloadFormatVersion }),
    }),
  );
  return currentTarget;
}

export async function updateRoute(
  clients: ApiGatewayClients,
  apiId: string,
  apiType: ApiType,
  current: RouteRow,
  values: RouteValues,
) {
  if (current.twoWay && !values.twoWay) throw new Error(TWO_WAY_LOCKED);

  const { v2 } = clients;
  const { id: routeId } = current;
  const authorization = await routeAuthorizationOf(clients, apiId, apiType, values);
  const route = await v2.send(new GetRouteCommand({ ApiId: apiId, RouteId: routeId }));
  const target =
    values.integration === "other"
      ? route.Target
      : await retarget(clients, apiId, apiType, routeId, route.Target, values);
  const turnOnTwoWay = isTwoWay(apiType, values) && !route.RouteResponseSelectionExpression;

  await v2.send(
    new UpdateRouteCommand({
      ApiId: apiId,
      RouteId: routeId,
      RouteKey: values.routeKey,
      Target: target,
      ...routeAuthorization(authorization),
      // Floci keeps the old AuthorizerId when only AuthorizationType changes; "" clears it
      AuthorizerId: authorization.authorizerId ?? "",
      RouteResponseSelectionExpression: turnOnTwoWay ? DEFAULT_KEY : undefined,
    }),
  );
  if (turnOnTwoWay) await addRouteResponse(v2, apiId, routeId);
}

// The console has no integration screen, so delete integrations no route uses anymore
export async function deleteRoute(clients: ApiGatewayClients, apiId: string, routeId: string) {
  const { v2 } = clients;
  const route = await v2.send(new GetRouteCommand({ ApiId: apiId, RouteId: routeId }));
  await v2.send(new DeleteRouteCommand({ ApiId: apiId, RouteId: routeId }));

  const integrationId = integrationIdOf(route.Target);
  if (!integrationId) return;
  const routes = await getRoutes(clients, apiId);
  if (!routes.some((other) => other.Target === route.Target)) {
    await v2.send(new DeleteIntegrationCommand({ ApiId: apiId, IntegrationId: integrationId }));
  }
}
