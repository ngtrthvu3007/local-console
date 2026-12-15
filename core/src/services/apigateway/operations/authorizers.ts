import {
  AuthorizerType,
  CreateAuthorizerCommand,
  DeleteAuthorizerCommand,
  UpdateAuthorizerCommand,
  type APIGatewayClient,
  type PatchOperation,
} from "@aws-sdk/client-api-gateway";
import {
  AuthorizerType as AuthorizerTypeV2,
  CreateAuthorizerCommand as CreateAuthorizerV2Command,
  DeleteAuthorizerCommand as DeleteAuthorizerV2Command,
  UpdateAuthorizerCommand as UpdateAuthorizerV2Command,
  type ApiGatewayV2Client,
} from "@aws-sdk/client-apigatewayv2";
import { API_TYPES, type ApiType, type AuthorizerRow } from "#services/apigateway/apis.ts";
import {
  cognitoPoolArn,
  identitySources,
  isLambdaAuthorizer,
} from "#services/apigateway/authorizers.ts";
import {
  AUTHORIZER_TYPES,
  IDENTITY_LIST_SEPARATOR,
  PAYLOAD_FORMAT_VERSIONS,
} from "#services/apigateway/constants.ts";
import { lambdaInvocationUri } from "#services/apigateway/integration.ts";
import { API_VERSIONS } from "#services/apigateway/paths.ts";
import type { AuthorizerValues } from "#services/apigateway/schemas.ts";
import { usedByText } from "#shared/utils/format.ts";
import { getRoutes, listResources } from "./apiDetail.ts";
import type { ApiRef } from "./apis.ts";

const REST_TYPES: readonly AuthorizerType[] = Object.values(AuthorizerType);
const V2_TYPES: readonly AuthorizerTypeV2[] = Object.values(AuthorizerTypeV2);

function fieldsOf(region: string, apiType: ApiType, values: AuthorizerValues) {
  const lambda = isLambdaAuthorizer(values.type);
  return {
    sources: identitySources(apiType, values.identityKind, values.identityNames),
    authorizerUri: lambda ? lambdaInvocationUri(region, values.functionArn) : undefined,
    poolArn:
      values.type === AUTHORIZER_TYPES.cognito ? cognitoPoolArn(region, values.poolId) : undefined,
    jwt:
      values.type === AUTHORIZER_TYPES.jwt
        ? { Issuer: values.issuer, Audience: values.audience }
        : undefined,
  };
}

export async function createAuthorizer(
  v1: APIGatewayClient,
  v2: ApiGatewayV2Client,
  region: string,
  { version, apiId }: ApiRef,
  apiType: ApiType,
  values: AuthorizerValues,
) {
  const { sources, authorizerUri, poolArn, jwt } = fieldsOf(region, apiType, values);
  if (version === API_VERSIONS.rest) {
    const { id = "" } = await v1.send(
      new CreateAuthorizerCommand({
        restApiId: apiId,
        name: values.name,
        type: REST_TYPES.find((type) => type === values.type),
        authorizerUri,
        providerARNs: poolArn ? [poolArn] : undefined,
        identitySource: sources.join(IDENTITY_LIST_SEPARATOR),
      }),
    );
    return id;
  }

  const simple = apiType === API_TYPES.http && Boolean(authorizerUri);
  const { AuthorizerId = "" } = await v2.send(
    new CreateAuthorizerV2Command({
      ApiId: apiId,
      Name: values.name,
      AuthorizerType: V2_TYPES.find((type) => type === values.type),
      AuthorizerUri: authorizerUri,
      IdentitySource: sources,
      JwtConfiguration: jwt,
      AuthorizerPayloadFormatVersion: simple ? PAYLOAD_FORMAT_VERSIONS.v2 : undefined,
      EnableSimpleResponses: simple || undefined,
    }),
  );
  return AuthorizerId;
}

function restPatch(
  current: AuthorizerRow,
  values: AuthorizerValues,
  fields: ReturnType<typeof fieldsOf>,
) {
  const operations: PatchOperation[] = [
    { op: "replace", path: "/name", value: values.name },
    { op: "replace", path: "/identitySource", value: fields.sources.join(IDENTITY_LIST_SEPARATOR) },
  ];
  if (fields.authorizerUri) {
    operations.push({ op: "replace", path: "/authorizerUri", value: fields.authorizerUri });
  }
  const oldPoolArn = current.providerArns?.[0];
  if (fields.poolArn && fields.poolArn !== oldPoolArn) {
    operations.push({ op: "add", path: "/providerARNs", value: fields.poolArn });
    if (oldPoolArn) operations.push({ op: "remove", path: "/providerARNs", value: oldPoolArn });
  }
  return operations;
}

export async function updateAuthorizer(
  v1: APIGatewayClient,
  v2: ApiGatewayV2Client,
  region: string,
  { version, apiId }: ApiRef,
  apiType: ApiType,
  current: AuthorizerRow,
  values: AuthorizerValues,
) {
  const fields = fieldsOf(region, apiType, values);
  if (version === API_VERSIONS.rest) {
    await v1.send(
      new UpdateAuthorizerCommand({
        restApiId: apiId,
        authorizerId: current.id,
        patchOperations: restPatch(current, values, fields),
      }),
    );
    return;
  }
  await v2.send(
    new UpdateAuthorizerV2Command({
      ApiId: apiId,
      AuthorizerId: current.id,
      Name: values.name,
      AuthorizerUri: fields.authorizerUri,
      IdentitySource: fields.sources,
      JwtConfiguration: fields.jwt,
    }),
  );
}

/** Method (`GET /items`) or route keys per authorizer ID: Floci deletes an authorizer still in use, and those calls then fail with 500. */
export async function authorizerUsers(
  v1: APIGatewayClient,
  v2: ApiGatewayV2Client,
  { version, apiId }: ApiRef,
) {
  const uses =
    version === API_VERSIONS.rest
      ? (await listResources(v1, apiId)).flatMap((resource) =>
          Object.values(resource.resourceMethods ?? {}).map((method) => ({
            id: method.authorizerId,
            user: `${method.httpMethod} ${resource.path}`,
          })),
        )
      : (await getRoutes(v2, apiId)).map((route) => ({
          id: route.AuthorizerId,
          user: route.RouteKey ?? "",
        }));
  const users: Record<string, string[]> = {};
  for (const { id, user } of uses) if (id) (users[id] ??= []).push(user);
  return users;
}

export async function deleteAuthorizer(
  v1: APIGatewayClient,
  v2: ApiGatewayV2Client,
  api: ApiRef,
  authorizerId: string,
) {
  const reason = usedByText((await authorizerUsers(v1, v2, api))[authorizerId] ?? []);
  if (reason) throw new Error(reason);

  const { version, apiId } = api;
  if (version === API_VERSIONS.rest) {
    await v1.send(new DeleteAuthorizerCommand({ restApiId: apiId, authorizerId }));
    return;
  }
  await v2.send(new DeleteAuthorizerV2Command({ ApiId: apiId, AuthorizerId: authorizerId }));
}
