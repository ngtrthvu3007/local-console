import { fillPath, servicePath } from "#shared/utils/paths.ts";

export const APIGATEWAY_SERVICE_ID = "apigateway";

export const API_VERSIONS = { rest: "v1", v2: "v2" } as const;
export type ApiVersion = (typeof API_VERSIONS)[keyof typeof API_VERSIONS];

export const API_TABS = {
  resources: "resources",
  routes: "routes",
  authorizers: "authorizers",
  stages: "stages",
} as const;
export type ApiTab = (typeof API_TABS)[keyof typeof API_TABS];

export const SEARCH_PARAMS = { tab: "tab" } as const;

export const APIGATEWAY_ROUTE_PATTERNS = {
  apis: "apis",
  create: "apis/create",
  api: ":version/:apiId",
} as const;

const fullPath = servicePath(APIGATEWAY_SERVICE_ID);

export const isApiVersion = (value: string | undefined): value is ApiVersion =>
  value === API_VERSIONS.rest || value === API_VERSIONS.v2;

export const apigatewayRoutes = {
  apis: fullPath(APIGATEWAY_ROUTE_PATTERNS.apis),
  create: fullPath(APIGATEWAY_ROUTE_PATTERNS.create),
  api: (version: ApiVersion, apiId: string) =>
    fillPath(fullPath(APIGATEWAY_ROUTE_PATTERNS.api), { version, apiId }),
};
