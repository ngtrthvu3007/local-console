import { servicePath, withQuery } from "#shared/utils/paths.ts";
import { SECRET_ARN_MARKER, SECRET_ARN_SUFFIX_LENGTH } from "./constants.ts";

export const SECRETS_SERVICE_ID = "secretsmanager";

// Secret names may contain "/", so they go in the query string (like S3's ?key=)
export const SEARCH_PARAMS = { name: "name" } as const;

export const SECRETS_ROUTE_PATTERNS = {
  secrets: "secrets",
  createSecret: "secrets/create",
  secret: "secrets/detail",
} as const;

const fullPath = servicePath(SECRETS_SERVICE_ID);

export const secretNameOfArn = (arn: string) =>
  arn.slice(arn.indexOf(SECRET_ARN_MARKER) + SECRET_ARN_MARKER.length, -SECRET_ARN_SUFFIX_LENGTH);

const secret = (name: string) =>
  withQuery(fullPath(SECRETS_ROUTE_PATTERNS.secret), { [SEARCH_PARAMS.name]: name });

export const secretsRoutes = {
  secrets: fullPath(SECRETS_ROUTE_PATTERNS.secrets),
  createSecret: fullPath(SECRETS_ROUTE_PATTERNS.createSecret),
  secret,
  // CloudFormation (physical ID) and RDS (rds!… secrets) only provide ARNs
  secretOfArn: (arn: string) => secret(secretNameOfArn(arn)),
};
