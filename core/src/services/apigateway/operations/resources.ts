import {
  CreateResourceCommand,
  DeleteMethodCommand,
  DeleteResourceCommand,
  PutIntegrationCommand,
  PutMethodCommand,
  UpdateMethodCommand,
} from "@aws-sdk/client-api-gateway";
import type { Authorization } from "#services/apigateway/authorizers.ts";
import {
  GREEDY_LEAF_REASON,
  HAS_CHILDREN_REASON,
  INTEGRATION_TYPES,
  LAMBDA_INVOKE_METHOD,
  resourceNotFoundMessage,
} from "#services/apigateway/constants.ts";
import { lambdaInvocationUri } from "#services/apigateway/integration.ts";
import { pathParamsOf } from "#services/apigateway/invokeUrl.ts";
import { API_VERSIONS } from "#services/apigateway/paths.ts";
import type { MethodValues } from "#services/apigateway/schemas.ts";
import { listResources } from "./apiDetail.ts";
import type { ApiGatewayClients } from "./apis.ts";
import { authorizationFor } from "./authorizers.ts";

async function findResource(clients: ApiGatewayClients, apiId: string, resourceId: string) {
  const resources = await listResources(clients, apiId);
  const resource = resources.find(({ id }) => id === resourceId);
  if (!resource) throw new Error(resourceNotFoundMessage(resourceId));
  return { resource, resources };
}

export const getResource = async (clients: ApiGatewayClients, apiId: string, resourceId: string) =>
  (await findResource(clients, apiId, resourceId)).resource;

export async function createResource(
  clients: ApiGatewayClients,
  apiId: string,
  parentId: string,
  pathPart: string,
) {
  const { resource: parent } = await findResource(clients, apiId, parentId);
  if (pathParamsOf(parent.pathPart ?? "").some(({ greedy }) => greedy)) {
    throw new Error(GREEDY_LEAF_REASON);
  }

  const { id = "", path = "" } = await clients.v1.send(
    new CreateResourceCommand({ restApiId: apiId, parentId, pathPart }),
  );
  return { id, path };
}

/** Floci deletes a parent and leaves its children orphaned, so only leaf resources can be deleted. */
export async function deleteResource(
  clients: ApiGatewayClients,
  apiId: string,
  resourceId: string,
) {
  const { resources } = await findResource(clients, apiId, resourceId);
  if (resources.some(({ parentId }) => parentId === resourceId)) {
    throw new Error(HAS_CHILDREN_REASON);
  }

  await clients.v1.send(new DeleteResourceCommand({ restApiId: apiId, resourceId }));
}

const integrationOf = (region: string, values: MethodValues) =>
  values.integration === "lambda"
    ? {
        type: INTEGRATION_TYPES.awsProxy,
        integrationHttpMethod: LAMBDA_INVOKE_METHOD,
        uri: lambdaInvocationUri(region, values.functionArn),
      }
    : {
        type: INTEGRATION_TYPES.httpProxy,
        integrationHttpMethod: values.httpMethod,
        uri: values.url,
      };

// Floci keeps the old authorizerId when only authorizationType changes; send "" to clear it (a remove patch has no effect)
const authorizationPatch = ({ authorizationType, authorizerId = "" }: Authorization) => [
  { op: "replace" as const, path: "/authorizationType", value: authorizationType },
  { op: "replace" as const, path: "/authorizerId", value: authorizerId },
];

// PutIntegration overwrites the target, so "other" (IaC-made) integrations are left untouched
export async function saveMethod(
  clients: ApiGatewayClients,
  apiId: string,
  resourceId: string,
  values: MethodValues,
  isNew: boolean,
) {
  const { v1, region } = clients;
  const authorization = await authorizationFor(
    clients,
    { version: API_VERSIONS.rest, apiId },
    values.authorization,
  );
  const method = { restApiId: apiId, resourceId, httpMethod: values.httpMethod };
  if (isNew) {
    await v1.send(new PutMethodCommand({ ...method, ...authorization }));
  } else {
    await v1.send(
      new UpdateMethodCommand({ ...method, patchOperations: authorizationPatch(authorization) }),
    );
  }
  if (values.integration !== "other") {
    await v1.send(new PutIntegrationCommand({ ...method, ...integrationOf(region, values) }));
  }
}

export const deleteMethod = (
  { v1 }: ApiGatewayClients,
  apiId: string,
  resourceId: string,
  httpMethod: string,
) => v1.send(new DeleteMethodCommand({ restApiId: apiId, resourceId, httpMethod }));
