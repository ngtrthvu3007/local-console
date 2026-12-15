import type { APIGatewayClient } from "@aws-sdk/client-api-gateway";
import type { ApiGatewayV2Client } from "@aws-sdk/client-apigatewayv2";
import { bindClient } from "#shared/utils/bindClient.ts";
import { errorMessage } from "#shared/utils/errorMessage.ts";
import type { LambdaService } from "#services/lambda/service.ts";
import { API_TYPES, type ApiType, type AuthorizerRow } from "./apis.ts";
import { isLambdaAuthorizer, type Authorization } from "./authorizers.ts";
import { DEFAULT_KEY, GRANT_FAILED_PREFIX } from "./constants.ts";
import {
  executeApiSourceArn,
  permissionStatementId,
  type PermissionTarget,
} from "./lambdaPermissions.ts";
import { listAuthorizers, listResources, listRoutes, listStages } from "./operations/apiDetail.ts";
import {
  createApi,
  deleteApi,
  getApi,
  listApis,
  updateApi,
  type ApiRef,
  type ApiSettings,
} from "./operations/apis.ts";
import {
  createResource,
  deleteMethod,
  deleteResource,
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
  v2: ApiGatewayV2Client; // HTTP / WebSocket API
  lambda: Pick<LambdaService, "addPermission">;
  region: string;
}

// v1: REST API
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

  const grantRoute = (apiId: string, values: RouteValues) =>
    values.integration === "lambda" && values.grant
      ? grantInvoke(apiId, values.functionArn, { kind: "route", routeKey: values.routeKey })
      : Promise.resolve([]);

  const grantAuthorizer = (apiId: string, authorizerId: string, values: AuthorizerValues) =>
    isLambdaAuthorizer(values.type) && values.grant
      ? grantInvoke(apiId, values.functionArn, { kind: "authorizer", authorizerId })
      : Promise.resolve([]);

  return {
    ...bindClient(v1, { listResources, createResource, deleteResource, deleteMethod }),
    ...bindClient(v2, { listRoutes, deleteRoute }),
    listApis: () => listApis(v1, v2),
    getApi: (api: ApiRef) => getApi(v1, v2, api),
    deleteApi: (api: ApiRef) => deleteApi(v1, v2, api),
    listAuthorizers: (api: ApiRef) => listAuthorizers(v1, v2, api),
    listStages: (api: ApiRef) => listStages(v1, v2, api),

    createApi: async (values: ApiValues) => {
      const api = await createApi(v1, v2, values);
      const quickCreate = values.type === API_TYPES.http && values.functionArn && values.grant;
      const failures = quickCreate
        ? await grantInvoke(api.apiId, values.functionArn, { kind: "route", routeKey: DEFAULT_KEY })
        : [];
      return { api, failures };
    },
    updateApi: (api: ApiRef, values: ApiSettings) => updateApi(v1, v2, api, values),
    createStage: (api: ApiRef, name: string, autoDeploy: boolean) =>
      createStage(v1, v2, api, name, autoDeploy),
    deleteStage: (api: ApiRef, name: string) => deleteStage(v1, v2, api, name),

    saveMethod: async (
      apiId: string,
      resource: { id: string; path: string },
      values: MethodValues,
      authorization: Authorization,
      isNew: boolean,
    ) => {
      await saveMethod(v1, region, apiId, resource.id, values, authorization, isNew);
      const target: PermissionTarget = {
        kind: "method",
        method: values.httpMethod,
        path: resource.path,
      };
      const failures =
        values.integration === "lambda" && values.grant
          ? await grantInvoke(apiId, values.functionArn, target)
          : [];
      return { failures };
    },

    createRoute: async (
      apiId: string,
      apiType: ApiType,
      values: RouteValues,
      authorization: Authorization,
    ) => {
      await createRoute(v2, apiId, apiType, values, authorization);
      return { failures: await grantRoute(apiId, values) };
    },
    updateRoute: async (
      apiId: string,
      apiType: ApiType,
      routeId: string,
      values: RouteValues,
      authorization: Authorization,
    ) => {
      await updateRoute(v2, apiId, apiType, routeId, values, authorization);
      return { failures: await grantRoute(apiId, values) };
    },

    createAuthorizer: async (api: ApiRef, apiType: ApiType, values: AuthorizerValues) => {
      const authorizerId = await createAuthorizer(v1, v2, region, api, apiType, values);
      return { authorizerId, failures: await grantAuthorizer(api.apiId, authorizerId, values) };
    },
    updateAuthorizer: async (
      api: ApiRef,
      apiType: ApiType,
      current: AuthorizerRow,
      values: AuthorizerValues,
    ) => {
      await updateAuthorizer(v1, v2, region, api, apiType, current, values);
      return { failures: await grantAuthorizer(api.apiId, current.id, values) };
    },
    authorizerUsers: (api: ApiRef) => authorizerUsers(v1, v2, api),
    deleteAuthorizer: (api: ApiRef, authorizerId: string) =>
      deleteAuthorizer(v1, v2, api, authorizerId),
  };
}

export type ApiGatewayService = ReturnType<typeof createApiGatewayService>;
