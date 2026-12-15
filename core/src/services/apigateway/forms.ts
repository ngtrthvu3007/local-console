import type { Method } from "@aws-sdk/client-api-gateway";
import { API_TYPES, type ApiType, type AuthorizerRow } from "./apis.ts";
import { cognitoPoolIdOfProviderArn, identityNamesOf } from "./authorizers.ts";
import {
  AUTH_NONE,
  AUTHORIZER_TYPES_BY_API,
  DEFAULT_IDENTITY_HEADER,
  DEFAULT_KEY,
  DEFAULT_METHOD,
  DEFAULT_ROUTE_SELECTION,
  IDENTITY_SEPARATOR,
  ROOT_PATH,
  ROUTE_KEY_SEPARATOR,
} from "./constants.ts";
import { functionArnOfUri, integrationFormOf } from "./integration.ts";
import type { RouteRow } from "./routeRows.ts";
import type { ApiForm, AuthorizerForm, MethodForm, RouteForm } from "./schemas.ts";

export const API_FORM_DEFAULTS: ApiForm = {
  type: API_TYPES.http,
  name: "",
  description: "",
  functionArn: "",
  grant: true,
  routeSelection: DEFAULT_ROUTE_SELECTION,
};

export const METHOD_FORM_DEFAULTS: Omit<MethodForm, "httpMethod"> = {
  integration: "lambda",
  functionArn: "",
  grant: true,
  url: "",
  authorization: AUTH_NONE,
};

export const ROUTE_FORM_DEFAULTS: RouteForm = {
  method: DEFAULT_METHOD,
  path: ROOT_PATH,
  isDefault: false,
  routeKey: "",
  integration: "lambda",
  functionArn: "",
  grant: true,
  url: "",
  authorization: AUTH_NONE,
  twoWay: true,
};

export const authorizerFormDefaults = (apiType: ApiType): AuthorizerForm => ({
  name: "",
  type: AUTHORIZER_TYPES_BY_API[apiType][0],
  functionArn: "",
  grant: true,
  poolId: "",
  issuer: "",
  audience: "",
  identityKind: "header",
  identityNames: DEFAULT_IDENTITY_HEADER,
});

export function authorizationValue(authorizerId?: string, authorizationType?: string) {
  if (authorizerId) return authorizerId;
  return authorizationType || AUTH_NONE;
}

export function methodFormOf(method: Method): MethodForm {
  const { type, uri } = method.methodIntegration ?? {};
  return {
    httpMethod: method.httpMethod ?? "",
    ...integrationFormOf(type, uri, true),
    grant: true,
    authorization: authorizationValue(method.authorizerId, method.authorizationType),
  };
}

/** The WebSocket form only supports Lambda targets, so IaC-created HTTP proxy routes are locked like unknown types. */
export function routeFormOf(apiType: ApiType, route: RouteRow): RouteForm {
  const [method, path = ""] = route.key.split(ROUTE_KEY_SEPARATOR);
  const httpKey = apiType === API_TYPES.http && route.key !== DEFAULT_KEY;
  return {
    ...ROUTE_FORM_DEFAULTS,
    method: httpKey ? method : DEFAULT_METHOD,
    path: httpKey ? path : ROOT_PATH,
    isDefault: apiType === API_TYPES.http && route.key === DEFAULT_KEY,
    routeKey: route.key,
    ...integrationFormOf(route.integrationType, route.integrationUri, apiType === API_TYPES.http),
    authorization: authorizationValue(route.authorizerId, route.authorizationType),
    twoWay: route.twoWay,
  };
}

export function authorizerFormOf(current: AuthorizerRow): AuthorizerForm {
  const { kind, names } = identityNamesOf(current.identitySource);
  return {
    name: current.name,
    type: current.type,
    functionArn: functionArnOfUri(current.target) ?? "",
    grant: true,
    poolId: cognitoPoolIdOfProviderArn(current.providerArns?.[0] ?? ""),
    issuer: current.issuer ?? "",
    audience: (current.audience ?? []).join(IDENTITY_SEPARATOR),
    identityKind: kind,
    identityNames: names.join(IDENTITY_SEPARATOR),
  };
}
