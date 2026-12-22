import { FLOCI_ACCOUNT_ID } from "#shared/constants.ts";
import { isRecord } from "#shared/utils/json.ts";
import {
  ANY_METHOD,
  APIGATEWAY_PRINCIPAL,
  ARN_WILDCARD,
  AUTHORIZERS_ARN_SEGMENT,
  EXECUTE_API_ARN_PREFIX,
  ROUTE_KEY_SEPARATOR,
  SOURCE_ARN_KEY,
  STATEMENT_ID_MAX_LENGTH,
  STATEMENT_ID_PREFIX,
} from "./constants.ts";

export type ApiGatewaySource = { apiId: string; stage: string; method: string; path: string };

export type ApiGatewayPermission = ApiGatewaySource & { statementIds: string[] };

// The policy can be user-written and malformed, so don't trust its shape
function statementsOf(policy: string): unknown[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(policy);
  } catch {
    return [];
  }
  if (!isRecord(parsed)) return [];
  const { Statement } = parsed;
  if (Array.isArray(Statement)) return Statement;
  if (Statement) return [Statement];
  return [];
}

function sourceArnOf(statement: Record<string, unknown>): string | undefined {
  const { Condition } = statement;
  if (!isRecord(Condition)) return undefined;
  for (const operator of Object.values(Condition)) {
    if (isRecord(operator) && typeof operator[SOURCE_ARN_KEY] === "string") {
      return operator[SOURCE_ARN_KEY];
    }
  }
  return undefined;
}

const ANY_API_SOURCE: ApiGatewaySource = {
  apiId: ARN_WILDCARD,
  stage: ARN_WILDCARD,
  method: ARN_WILDCARD,
  path: "",
};

// arn:aws:execute-api:<region>:<account>:<apiId>/<stage>/<method>/<path...>
function sourceOfArn(arn: string): ApiGatewaySource {
  const [apiId, stage = ARN_WILDCARD, method = ARN_WILDCARD, ...rest] = arn
    .split(":")
    .slice(5)
    .join(":")
    .split("/");
  const path = rest.length ? `/${rest.join("/")}` : "";
  return { apiId, stage, method, path };
}

/**
 * Statements differing only by stage (CDK adds a test-invoke-stage copy) merge into one entry that
 * keeps every Sid, so removing the entry removes all of them.
 */
export function apiGatewaySourcesOf(policy: string): ApiGatewayPermission[] {
  const found = new Map<string, ApiGatewayPermission>();
  for (const statement of statementsOf(policy)) {
    if (!isRecord(statement) || !isRecord(statement.Principal)) continue;
    const { Service } = statement.Principal;
    const services = Array.isArray(Service) ? Service : [Service];
    if (!services.includes(APIGATEWAY_PRINCIPAL)) continue;
    const arn = sourceArnOf(statement);
    if (arn !== undefined && !arn.startsWith(EXECUTE_API_ARN_PREFIX)) continue;
    const source = arn === undefined ? ANY_API_SOURCE : sourceOfArn(arn);
    const key = `${source.apiId}|${source.method}|${source.path}`;
    const permission = found.get(key) ?? { ...source, statementIds: [] };
    if (typeof statement.Sid === "string") permission.statementIds.push(statement.Sid);
    found.set(key, permission);
  }
  return [...found.values()];
}

export type PermissionTarget =
  | { kind: "method"; method: string; path: string }
  | { kind: "route"; routeKey: string }
  | { kind: "authorizer"; authorizerId: string };

const STATEMENT_ID_INVALID = /[^A-Za-z0-9_-]/g;
const STATEMENT_ID_REPLACEMENT = "_";

const methodPart = (method: string) => (method === ANY_METHOD ? ARN_WILDCARD : method);
const pathPart = (path: string) => path.replace(/^\//, "");

// Same shape the AWS console creates (stage is always *)
function sourcePath(target: PermissionTarget) {
  if (target.kind === "authorizer") return `${AUTHORIZERS_ARN_SEGMENT}/${target.authorizerId}`;
  if (target.kind === "method") {
    return `${ARN_WILDCARD}/${methodPart(target.method)}/${pathPart(target.path)}`;
  }
  const [method, path] = target.routeKey.split(ROUTE_KEY_SEPARATOR);
  return path === undefined
    ? `${ARN_WILDCARD}/${method}`
    : `${ARN_WILDCARD}/${methodPart(method)}/${pathPart(path)}`;
}

export const executeApiSourceArn = (region: string, apiId: string, target: PermissionTarget) =>
  `${EXECUTE_API_ARN_PREFIX}${region}:${FLOCI_ACCOUNT_ID}:${apiId}/${sourcePath(target)}`;

// Same API + method / route / authorizer gives the same ID, so re-attaching adds no duplicate statement.
// FNV-1a keeps IDs distinct even when the readable part is sanitized or truncated
const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const HASH_RADIX = 36;

function shortHash(text: string) {
  let hash = FNV_OFFSET;
  for (const char of text) hash = Math.imul(hash ^ (char.codePointAt(0) ?? 0), FNV_PRIME) >>> 0;
  return hash.toString(HASH_RADIX);
}

export function permissionStatementId(apiId: string, target: PermissionTarget) {
  const path = sourcePath(target);
  const hash = shortHash(path);
  const readable = `${STATEMENT_ID_PREFIX}-${apiId}-${path}`
    .replace(STATEMENT_ID_INVALID, STATEMENT_ID_REPLACEMENT)
    .slice(0, STATEMENT_ID_MAX_LENGTH - hash.length - 1);
  return `${readable}-${hash}`;
}

/**
 * Keeping the same function on edit skips the grant: a duplicate statement makes Lambda return 409,
 * which the browser logs as console.error. `sameTarget = false` means the SourceArn changed
 * (new route key), so grant again even for the same function.
 */
export const grantIfChanged = <T extends { grant: boolean; functionArn: string }>(
  values: T,
  currentArn = "",
  sameTarget = true,
) => ({
  ...values,
  grant: values.grant && (values.functionArn !== currentArn || !sameTarget),
});
