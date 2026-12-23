import type { EventSourceMappingConfiguration } from "@aws-sdk/client-lambda";
import { DETAIL_SEPARATOR } from "#shared/constants.ts";
import { isArnOrQualified, lastArnPart } from "#shared/utils/arn.ts";
import { isRecord } from "#shared/utils/json.ts";
import type { ApiRow } from "#services/apigateway/apis.ts";
import {
  ANY_METHOD,
  ARN_WILDCARD,
  AUTHORIZERS_ARN_SEGMENT,
} from "#services/apigateway/constants.ts";
import type {
  ApiGatewayPermission,
  ApiGatewaySource,
} from "#services/apigateway/lambdaPermissions.ts";
import { apigatewayRoutes } from "#services/apigateway/paths.ts";
import type { PoolTrigger } from "#services/cognito/operations/pools.ts";
import { cognitoRoutes, POOL_TABS } from "#services/cognito/paths.ts";
import type { EventSources } from "#services/eventbridge/operations/eventSources.ts";
import { eventbridgeRoutes } from "#services/eventbridge/paths.ts";
import type { NotificationRule } from "#services/s3/notificationRules.ts";
import { secretsRoutes } from "#services/secretsmanager/paths.ts";
import { stepfunctionsRoutes } from "#services/stepfunctions/paths.ts";
import { summarizeFilterPolicy } from "#services/sns/filterPolicy.ts";
import type { Subscription } from "#services/sns/topics.ts";
import { VIEW_ONLY_SOURCES, type TriggerRowSource } from "./constants.ts";
import { mappingSourceOf } from "./helpers.ts";
import { mappingDetails } from "./mappingOptions.ts";

const ROTATION_DETAILS = "Rotation";
const ANY_API_RESOURCE = "Any API";
const ANY_API_DETAILS = "Permission has no source ARN";
export const NO_INVOKE_PERMISSION = "No invoke permission for API Gateway";
export const NO_ROUTE = "No route (permission only)";
const LAMBDA_INVOKE_RESOURCE = "arn:aws:states:::lambda:invoke";
const TASK_STATE_TYPE = "Task";
const STATE_NAMES_SEPARATOR = ", ";

export interface TriggerRow {
  id: string;
  source: TriggerRowSource;
  resource: string;
  details: string;
  rule?: NotificationRule;
  subscriptionArn?: string;
  mapping?: EventSourceMappingConfiguration;
  /** Set only on a route-less API Gateway row: the policy statements that deleting it removes. */
  statementIds?: string[];
  href?: string;
  warning?: string;
}

/** A route-less API Gateway row can be deleted: its permission is all that is left. */
export const isViewOnly = (row: TriggerRow) =>
  VIEW_ONLY_SOURCES.includes(row.source) && !row.statementIds?.length;

// Includes ARNs with a version / alias (my-function:prod)
export const targetsFunction = (rule: NotificationRule, functionArn: string) =>
  rule.destination === "lambda" && isArnOrQualified(rule.arn, functionArn);

export const sameRule = (left: NotificationRule, right: NotificationRule) =>
  JSON.stringify(left) === JSON.stringify(right);

export const s3Row = (bucket: string, rule: NotificationRule, index: number): TriggerRow => ({
  id: `s3:${bucket}:${rule.id || index}`,
  source: "s3",
  resource: bucket,
  details: [rule.events.join(", "), rule.prefix, rule.suffix]
    .filter(Boolean)
    .join(DETAIL_SEPARATOR),
  rule,
});

export const MAPPING_PREFIX = "mapping:";

export function mappingRow(mapping: EventSourceMappingConfiguration): TriggerRow {
  const { source, resource } = mappingSourceOf(mapping.EventSourceArn ?? "");

  return {
    id: `${MAPPING_PREFIX}${mapping.UUID}`,
    source,
    resource,
    details: mappingDetails(source, mapping),
    mapping,
  };
}

export const snsRow = (subscription: Subscription): TriggerRow => ({
  id: `sns:${subscription.arn}`,
  source: "sns",
  resource: lastArnPart(subscription.topicArn),
  details: summarizeFilterPolicy(subscription.filterPolicy),
  subscriptionArn: subscription.arn,
});

export const eventSourceRows = ({ rules, schedules }: EventSources): TriggerRow[] => [
  ...rules.map(({ bus, rule }): TriggerRow => ({
    id: `eventbridge:${bus}/${rule}`,
    source: "eventbridge",
    resource: rule,
    details: `Bus ${bus}`,
    href: eventbridgeRoutes.rule(bus, rule),
  })),
  ...schedules.map(({ group, name }): TriggerRow => ({
    id: `scheduler:${group}/${name}`,
    source: "scheduler",
    resource: name,
    details: `Group ${group}`,
    href: eventbridgeRoutes.schedule(group, name),
  })),
];

export const cognitoRow = ({ poolId, poolName, label }: PoolTrigger): TriggerRow => ({
  id: `cognito:${poolId}:${label}`,
  source: "cognito",
  resource: poolName,
  details: label,
  href: cognitoRoutes.pool(poolId, POOL_TABS.triggers),
});

export const rotationRow = (name: string): TriggerRow => ({
  id: `secretsmanager:${name}`,
  source: "secretsmanager",
  resource: name,
  details: ROTATION_DETAILS,
  href: secretsRoutes.secret(name),
});

// Lambda authorizer permissions look like <apiId>/authorizers/<authorizerId>, with no method
function triggerDetailsOf({ stage, method, path }: ApiGatewaySource): string {
  if (stage === AUTHORIZERS_ARN_SEGMENT) return `Authorizer ${method}`;
  return [method, path].filter(Boolean).join(" ");
}

function apigatewayRow(source: ApiGatewaySource, apis: ApiRow[]): TriggerRow {
  const { apiId, method, path } = source;
  const id = `apigateway:${apiId}:${method}:${path}`;

  if (apiId === ARN_WILDCARD) {
    return { id, source: "apigateway", resource: ANY_API_RESOURCE, details: ANY_API_DETAILS };
  }

  const api = apis.find((row) => row.id === apiId);

  return {
    id,
    source: "apigateway",
    resource: api?.name ?? apiId,
    details: triggerDetailsOf(source),
    href: api && apigatewayRoutes.api(api.version, apiId),
  };
}

const matchesOrAny = (pattern: string, value: string) =>
  pattern === ARN_WILDCARD || pattern === value;

/** `*` matches anything, `/` included, as in IAM ArnLike. No RegExp: the pattern is policy data. */
function pathCovers(pattern: string, path: string) {
  if (!pattern) return true;
  const [prefix, ...middle] = pattern.split(ARN_WILDCARD);
  const suffix = middle.pop();
  if (suffix === undefined) return path === pattern;
  if (!path.startsWith(prefix)) return false;

  let from = prefix.length;
  for (const part of middle) {
    const at = path.indexOf(part, from);
    if (at < 0) return false;
    from = at + part.length;
  }

  return path.length - suffix.length >= from && path.endsWith(suffix);
}

const covers = (permission: ApiGatewaySource, integration: ApiGatewaySource) =>
  matchesOrAny(permission.apiId, integration.apiId) &&
  matchesOrAny(permission.method, integration.method) &&
  pathCovers(permission.path, integration.path);

/** An ANY route serves every method, so a method permission on its path is still in use. */
const servedByAnyRoute = (permission: ApiGatewaySource, integration: ApiGatewaySource) =>
  (integration.method === ANY_METHOD || integration.method === ARN_WILDCARD) &&
  matchesOrAny(permission.apiId, integration.apiId) &&
  pathCovers(permission.path, integration.path);

/** A grant on the whole API, a common IaC form for a Lambda authorizer that no route calls. */
const isApiWide = ({ method, path }: ApiGatewaySource) =>
  method === ARN_WILDCARD && (!path || path === `/${ARN_WILDCARD}`);

/** Authorizer and Any API permissions never have a route, so they are not left over. */
function uncoveredPermissionRow(
  permission: ApiGatewayPermission,
  apis: ApiRow[],
  areRoutesKnown: (apiId: string) => boolean,
): TriggerRow {
  const row = apigatewayRow(permission, apis);
  const { apiId, stage, statementIds } = permission;
  const hasNoRouteByNature = stage === AUTHORIZERS_ARN_SEGMENT || apiId === ARN_WILDCARD;
  const mayServeAuthorizer = isApiWide(permission) && apis.some((api) => api.id === apiId);
  if (hasNoRouteByNature || mayServeAuthorizer || !areRoutesKnown(apiId)) return row;

  return {
    ...row,
    warning: NO_ROUTE,
    statementIds: statementIds.length ? statementIds : undefined,
  };
}

/**
 * A deleted API leaves its policy behind with no row in apis: show the ID without a link.
 * A route-less row can be deleted, so a permission is marked only when its API's routes are known.
 */
export function apigatewayTriggerRows(
  permissions: ApiGatewayPermission[],
  integrations: ApiGatewaySource[],
  apis: ApiRow[],
  areRoutesKnown: (apiId: string) => boolean,
): TriggerRow[] {
  const integrationRows = integrations.map((integration) => ({
    ...apigatewayRow(integration, apis),
    warning: permissions.some((permission) => covers(permission, integration))
      ? undefined
      : NO_INVOKE_PERMISSION,
  }));
  const permissionRows = permissions
    .filter((permission) => !integrations.some((integration) => covers(permission, integration)))
    .map((permission) =>
      integrations.some((integration) => servedByAnyRoute(permission, integration))
        ? apigatewayRow(permission, apis)
        : uncoveredPermissionRow(permission, apis, areRoutesKnown),
    );

  return [...integrationRows, ...permissionRows];
}

function invokedFunction(state: Record<string, unknown>): unknown {
  const { Type, Resource, Parameters, Arguments } = state;
  if (Type !== TASK_STATE_TYPE || typeof Resource !== "string") return undefined;
  if (!Resource.startsWith(LAMBDA_INVOKE_RESOURCE)) return Resource;
  const parameters = isRecord(Parameters) ? Parameters : Arguments;
  return isRecord(parameters) ? parameters.FunctionName : undefined;
}

export function statesInvoking(definition: string, functionName: string, functionArn: string) {
  const found: string[] = [];
  const invokes = (target: unknown) =>
    typeof target === "string" &&
    (target === functionName || isArnOrQualified(target, functionArn));

  const visit = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!isRecord(node)) return;

    if (isRecord(node.States)) {
      for (const [name, state] of Object.entries(node.States)) {
        if (isRecord(state) && invokes(invokedFunction(state))) found.push(name);
      }
    }

    Object.values(node).forEach(visit);
  };

  try {
    visit(JSON.parse(definition));
  } catch {
    return [];
  }
  return found;
}

export const stateMachineRow = (machine: string, states: string[]): TriggerRow => ({
  id: `stepfunctions:${machine}`,
  source: "stepfunctions",
  resource: machine,
  details: states.join(STATE_NAMES_SEPARATOR),
  href: stepfunctionsRoutes.stateMachine(machine),
});
