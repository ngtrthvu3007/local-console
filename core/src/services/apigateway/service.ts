import type { APIGatewayClient, Method } from "@aws-sdk/client-api-gateway";
import type { ApiGatewayV2Client } from "@aws-sdk/client-apigatewayv2";
import { bindClient } from "#shared/utils/bindClient.ts";
import { errorMessage } from "#shared/utils/errorMessage.ts";
import type { LambdaService } from "#services/lambda/service.ts";
import { API_TYPES, type ApiType, type AuthorizerRow } from "./apis.ts";
import { isLambdaAuthorizer } from "./authorizers.ts";
import { DEFAULT_KEY, GRANT_FAILED_PREFIX } from "./constants.ts";
import { authorizerFormOf, methodFormOf, routeFormOf } from "./forms.ts";
import {
  executeApiSourceArn,
  grantIfChanged,
  permissionStatementId,
  type PermissionTarget,
} from "./lambdaPermissions.ts";
import type { RouteRow } from "./routeRows.ts";
import { listAuthorizers, listResources, listRoutes, listStages } from "./operations/apiDetail.ts";
import {
  createApi,
  deleteApi,
  getApi,
  listApis,
  updateApi,
  type ApiGatewayClients,
  type ApiRef,
} from "./operations/apis.ts";
import {
  createResource,
  deleteMethod,
  deleteResource,
  getResource,
  saveMethod,
} from "./operations/resources.ts";
import {
  authorizerUsers,
  createAuthorizer,
  deleteAuthorizer,
  updateAuthorizer,
} from "./operations/authorizers.ts";
import { createRoute, deleteRoute, updateRoute } from "./operations/routes.ts";
import { createStage, deleteStage } from "./operations/stages.ts";
import type { ApiValues, AuthorizerValues, MethodValues, RouteValues } from "./schemas.ts";

interface ApiGatewayDeps {
  v2: ApiGatewayV2Client;
  lambda: Pick<LambdaService, "addPermission">;
  region: string;
}

// v1: REST APIs; v2: HTTP and WebSocket APIs
export function createApiGatewayService(
  v1: APIGatewayClient,
  { v2, lambda, region }: ApiGatewayDeps,
) {
  // Floci doesn't enforce this permission, but Lambda › Triggers reads the policy to show the API.
  // A failure is only reported; the main action still succeeds
  async function grantInvoke(apiId: string, functionArn: string, target: PermissionTarget) {
    try {
      await lambda.addPermission({
        functionArn,
        statementId: permissionStatementId(apiId, target),
        sourceArn: executeApiSourceArn(region, apiId, target),
      });
      return [];
    } catch (error) {
      return [`${GRANT_FAILED_PREFIX}${errorMessage(error)}`];
    }
  }

  const clients: ApiGatewayClients = { v1, v2, region };

  const grantRoute = (apiId: string, values: RouteValues) =>
    values.integration === "lambda" && values.grant
      ? grantInvoke(apiId, values.functionArn, { kind: "route", routeKey: values.routeKey })
      : Promise.resolve([]);

  const grantAuthorizer = (apiId: string, authorizerId: string, values: AuthorizerValues) =>
    isLambdaAuthorizer(values.type) && values.grant
      ? grantInvoke(apiId, values.functionArn, { kind: "authorizer", authorizerId })
      : Promise.resolve([]);

  return {
    ...bindClient(clients, {
      listApis,
      getApi,
      deleteApi,
      updateApi,
      listResources,
      getResource,
      createResource,
      deleteResource,
      deleteMethod,
      listRoutes,
      deleteRoute,
      listAuthorizers,
      authorizerUsers,
      deleteAuthorizer,
      listStages,
      createStage,
      deleteStage,
    }),

    createApi: async (values: ApiValues) => {
      const api = await createApi(clients, values);
      const quickCreate = values.type === API_TYPES.http && values.functionArn && values.grant;
      const failures = quickCreate
        ? await grantInvoke(api.apiId, values.functionArn, { kind: "route", routeKey: DEFAULT_KEY })
        : [];
      return { api, failures };
    },

    saveMethod: async (
      apiId: string,
      resource: { id: string; path: string },
      values: MethodValues,
      existing?: Method,
    ) => {
      await saveMethod(clients, apiId, resource.id, values, existing);
      const granted = grantIfChanged(values, existing && methodFormOf(existing).functionArn);
      const target: PermissionTarget = {
        kind: "method",
        method: values.httpMethod,
        path: resource.path,
      };
      const failures =
        granted.integration === "lambda" && granted.grant
          ? await grantInvoke(apiId, granted.functionArn, target)
          : [];
      return { failures };
    },

    createRoute: async (apiId: string, apiType: ApiType, values: RouteValues) => {
      const routeId = await createRoute(clients, apiId, apiType, values);
      return { routeId, failures: await grantRoute(apiId, values) };
    },
    // The route's SourceArn contains the route key, so a key change needs a new grant
    updateRoute: async (
      apiId: string,
      apiType: ApiType,
      current: RouteRow,
      values: RouteValues,
    ) => {
      await updateRoute(clients, apiId, apiType, current, values);
      const granted = grantIfChanged(
        values,
        routeFormOf(apiType, current).functionArn,
        values.routeKey === current.key,
      );
      return { failures: await grantRoute(apiId, granted) };
    },

    createAuthorizer: async (api: ApiRef, apiType: ApiType, values: AuthorizerValues) => {
      const authorizerId = await createAuthorizer(clients, api, apiType, values);
      return { authorizerId, failures: await grantAuthorizer(api.apiId, authorizerId, values) };
    },
    updateAuthorizer: async (
      api: ApiRef,
      apiType: ApiType,
      current: AuthorizerRow,
      values: AuthorizerValues,
    ) => {
      await updateAuthorizer(clients, api, apiType, current, values);
      const granted = grantIfChanged(values, authorizerFormOf(current).functionArn);
      return { failures: await grantAuthorizer(api.apiId, current.id, granted) };
    },
  };
}

export type ApiGatewayService = ReturnType<typeof createApiGatewayService>;
