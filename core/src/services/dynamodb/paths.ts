import { fillPath, servicePath } from "#shared/utils/paths.ts";

export const DYNAMODB_SERVICE_ID = "dynamodb";

export const TABLE_TABS = { items: "items", settings: "settings" } as const;

export const DYNAMODB_ROUTE_PATTERNS = {
  tables: "tables",
  createTable: "tables/create",
  table: "tables/:table",
} as const;

const fullPath = servicePath(DYNAMODB_SERVICE_ID);

export const dynamodbRoutes = {
  tables: fullPath(DYNAMODB_ROUTE_PATTERNS.tables),
  createTable: fullPath(DYNAMODB_ROUTE_PATTERNS.createTable),
  table: (table: string) => fillPath(fullPath(DYNAMODB_ROUTE_PATTERNS.table), { table }),
};
