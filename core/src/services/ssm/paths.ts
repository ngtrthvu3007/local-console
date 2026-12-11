import { servicePath, TAB_PARAM, withQuery } from "#shared/utils/paths.ts";

export const SSM_SERVICE_ID = "ssm";

// Parameter names contain "/", so they go in the query string (like S3's ?key=)
export const SEARCH_PARAMS = { name: "name", path: "path", recursive: "recursive" } as const;
export const RECURSIVE_VALUE = "1";

export const PARAMETER_TABS = { details: "details", history: "history" } as const;
export type ParameterTab = (typeof PARAMETER_TABS)[keyof typeof PARAMETER_TABS];

export const SSM_ROUTE_PATTERNS = {
  parameters: "parameters",
  createParameter: "parameters/create",
  editParameter: "parameters/edit",
  parameter: "parameters/detail",
} as const;

const fullPath = servicePath(SSM_SERVICE_ID);
const withName = (pattern: string, name: string) =>
  withQuery(fullPath(pattern), { [SEARCH_PARAMS.name]: name });

export const ssmRoutes = {
  parameters: fullPath(SSM_ROUTE_PATTERNS.parameters),
  createParameter: fullPath(SSM_ROUTE_PATTERNS.createParameter),
  editParameter: (name: string) => withName(SSM_ROUTE_PATTERNS.editParameter, name),
  parameter: (name: string, tab?: ParameterTab) =>
    withQuery(fullPath(SSM_ROUTE_PATTERNS.parameter), {
      [SEARCH_PARAMS.name]: name,
      [TAB_PARAM]: tab === PARAMETER_TABS.details ? undefined : tab,
    }),
};
