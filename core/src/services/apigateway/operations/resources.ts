import {
  CreateResourceCommand,
  DeleteMethodCommand,
  DeleteResourceCommand,
  PutIntegrationCommand,
  PutMethodCommand,
  UpdateMethodCommand,
  type Integration,
  type Method,
} from "@aws-sdk/client-api-gateway";
import type { Authorization } from "#services/apigateway/authorizers.ts";
import {
  GREEDY_LEAF_REASON,
  HAS_CHILDREN_REASON,
  INTEGRATION_TYPES,
  LAMBDA_INVOKE_METHOD,
  resourceNotFoundMessage,
} from "#services/apigateway/constants.ts";
import { methodFormOf } from "#services/apigateway/forms.ts";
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

/** PutIntegration replaces everything, so an integration of the same type keeps what the form doesn't show (method, timeout, mappings). A type switch starts fresh. */
const integrationOf = (region: string, values: MethodValues, current?: Integration) => {
  const type =
    values.integration === "lambda" ? INTEGRATION_TYPES.awsProxy : INTEGRATION_TYPES.httpProxy;
  const { httpMethod, ...kept } =
    current?.type === type ? current : {};
  return values.integration === "lambda"
    ? {
        ...kept,
        type,
        integrationHttpMethod: LAMBDA_INVOKE_METHOD,
        uri: lambdaInvocationUri(region, values.functionArn),
      }
    : {
        integrationHttpMethod: httpMethod ?? values.httpMethod,
        ...kept,
        type,
        uri: values.url,
      };
};

// Floci keeps the old authorizerId when only authorizationType changes; send "" to clear it (a remove patch has no effect)
const authorizationPatch = ({ authorizationType, authorizerId = "" }: Authorization) => [
  { op: "replace" as const, path: "/authorizationType", value: authorizationType },
  { op: "replace" as const, path: "/authorizerId", value: authorizerId },
];

const isSameTarget = (values: MethodValues, existing: Method) => {
  const { integration, functionArn, url } = methodFormOf(existing);
  return (
    values.integration === integration && values.functionArn === functionArn && values.url === url
  );
};

/** PutIntegration overwrites the target, so "other" (IaC-made) and unchanged integrations are left untouched. */
export async function saveMethod(
  clients: ApiGatewayClients,
  apiId: string,
  resourceId: string,
  values: MethodValues,
  existing?: Method,
) {
  const { v1, region } = clients;
  const authorization = await authorizationFor(
    clients,
    { version: API_VERSIONS.rest, apiId },
    values.authorization,
  );
  const method = { restApiId: apiId, resourceId, httpMethod: values.httpMethod };
  if (!existing) {
    await v1.send(new PutMethodCommand({ ...method, ...authorization }));
  } else {
    await v1.send(
      new UpdateMethodCommand({ ...method, patchOperations: authorizationPatch(authorization) }),
    );
  }
  if (values.integration !== "other" && !(existing && isSameTarget(values, existing))) {
    await v1.send(
      new PutIntegrationCommand({
        ...method,
        ...integrationOf(region, values, existing?.methodIntegration),
      }),
    );
  }
}

export const deleteMethod = (
  { v1 }: ApiGatewayClients,
  apiId: string,
  resourceId: string,
  httpMethod: string,
) => v1.send(new DeleteMethodCommand({ restApiId: apiId, resourceId, httpMethod }));
