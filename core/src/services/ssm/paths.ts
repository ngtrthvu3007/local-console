import { servicePath, withQuery } from "#shared/utils/paths.ts";

export const SSM_SERVICE_ID = "ssm";

// Tên parameter có "/" nên đưa vào query string (như ?key= của S3)
export const SEARCH_PARAMS = { name: "name" } as const;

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
  parameter: (name: string) => withName(SSM_ROUTE_PATTERNS.parameter, name),
};
