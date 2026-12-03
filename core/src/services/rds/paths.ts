import { fillPath, servicePath } from "#shared/utils/paths.ts";

export const RDS_SERVICE_ID = "rds";

export const DATABASE_TABS = {
  connectivity: "connectivity",
  configuration: "configuration",
  logs: "logs",
} as const;

export const RDS_ROUTE_PATTERNS = {
  databases: "databases",
  createDatabase: "databases/create",
  database: "databases/:database",
} as const;

const fullPath = servicePath(RDS_SERVICE_ID);

export const rdsRoutes = {
  databases: fullPath(RDS_ROUTE_PATTERNS.databases),
  createDatabase: fullPath(RDS_ROUTE_PATTERNS.createDatabase),
  database: (database: string) => fillPath(fullPath(RDS_ROUTE_PATTERNS.database), { database }),
};
