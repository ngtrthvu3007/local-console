import type { FunctionConfiguration } from "@aws-sdk/client-lambda";
import type { ApiListing, ApiRow } from "#services/apigateway/apis.ts";
import { ARN_WILDCARD, ROUTE_KEY_SEPARATOR } from "#services/apigateway/constants.ts";
import { functionArnOfUri } from "#services/apigateway/integration.ts";
import {
  apiGatewaySourcesOf,
  type ApiGatewaySource,
} from "#services/apigateway/lambdaPermissions.ts";
import { API_VERSIONS } from "#services/apigateway/paths.ts";
import type { ApiGatewayService } from "#services/apigateway/service.ts";
import type { CognitoService } from "#services/cognito/service.ts";
import type { DynamoDbService } from "#services/dynamodb/service.ts";
import type { EventBridgeService } from "#services/eventbridge/service.ts";
import {
  listBucketRules,
  overlapMessage,
  overlappingRule,
  toNotificationConfiguration,
  toNotificationRules,
  type NotificationRule,
} from "#services/s3/notificationRules.ts";
import type { S3Service } from "#services/s3/service.ts";
import type { SecretsService } from "#services/secretsmanager/service.ts";
import type { SnsService } from "#services/sns/service.ts";
import type { StepFunctionsService } from "#services/stepfunctions/service.ts";
import { isArnOrQualified } from "#shared/utils/arn.ts";
import type { TriggerFormOutput } from "#services/lambda/schemas.ts";
import type { LambdaService } from "#services/lambda/service.ts";
import { STREAM_OFF } from "#services/lambda/constants.ts";
import {
  apigatewayTriggerRows,
  cognitoRow,
  eventSourceRows,
  mappingRow,
  rotationRow,
  s3Row,
  sameRule,
  snsRow,
  stateMachineRow,
  statesInvoking,
  targetsFunction,
  type TriggerRow,
} from "#services/lambda/triggerRows.ts";

export interface TriggerServices {
  lambda: LambdaService;
  s3: S3Service;
  sns: SnsService;
  eventbridge: EventBridgeService;
  cognito: CognitoService;
  apigateway: ApiGatewayService;
  secrets: SecretsService;
  stepfunctions: StepFunctionsService;
  dynamodb: Pick<DynamoDbService, "getTable">;
}

export type AddTriggerInput = TriggerFormOutput;

export interface FunctionRef {
  name: string;
  arn: string;
}

export const functionRefOf = (configuration: FunctionConfiguration): FunctionRef => ({
  name: configuration.FunctionName!,
  arn: configuration.FunctionArn!,
});

// S3 has no per-rule API: read the bucket's whole config, edit the list, write it back
async function updateBucketRules(
  s3: S3Service,
  bucket: string,
  change: (rules: NotificationRule[]) => NotificationRule[],
) {
  const configuration = await s3.getBucketNotifications(bucket);
  await s3.saveBucketNotifications(
    bucket,
    toNotificationConfiguration(change(toNotificationRules(configuration)), configuration),
  );
}

const listS3Triggers = async (s3: S3Service, functionArn: string) =>
  (await listBucketRules(s3))
    .filter(({ rule }) => targetsFunction(rule, functionArn))
    .map(({ bucket, rule }, index) => s3Row(bucket, rule, index));

/** Such a URI resolves per stage, so whether its route calls the function is unknown. */
const STAGE_VARIABLE_REFERENCE = "${stageVariables.";

async function apiIntegrations(
  apigateway: ApiGatewayService,
  api: ApiRow,
  functionArn: string,
  unknownApiIds: Set<string>,
): Promise<ApiGatewaySource[]> {
  const callsFunction = (uri?: string) => {
    if (uri?.includes(STAGE_VARIABLE_REFERENCE)) unknownApiIds.add(api.id);
    const arn = functionArnOfUri(uri);
    return arn !== undefined && isArnOrQualified(arn, functionArn);
  };
  const source = (method: string, path: string) => ({
    apiId: api.id,
    stage: ARN_WILDCARD,
    method,
    path,
  });

  if (api.version === API_VERSIONS.rest) {
    const resources = await apigateway.listResources(api.id);

    return resources.flatMap((resource) =>
      Object.entries(resource.resourceMethods ?? {})
        .filter(([, method]) => callsFunction(method.methodIntegration?.uri))
        .map(([method]) => source(method, resource.path ?? "")),
    );
  }

  const routes = await apigateway.listRoutes(api.id);

  return routes
    .filter((route) => callsFunction(route.integrationUri))
    .map((route) => {
      const [method, path = ""] = route.key.split(ROUTE_KEY_SEPARATOR);
      return source(method, path);
    });
}

/** An API missing from a partial listing may still exist: only a complete listing proves it is gone. */
function routeKnowledge(listing: ApiListing | undefined, unknownApiIds: ReadonlySet<string>) {
  const isEveryFamilyListed = listing?.failures.length === 0;

  return (apiId: string) =>
    !unknownApiIds.has(apiId) &&
    (isEveryFamilyListed || Boolean(listing?.rows.some((api) => api.id === apiId)));
}

async function listApiGatewayTriggers(
  lambda: LambdaService,
  apigateway: ApiGatewayService,
  { name, arn }: FunctionRef,
) {
  const [policy, listing] = await Promise.all([
    lambda.getPolicy(name),
    apigateway.listApis().catch(() => undefined),
  ]);
  const permissions = apiGatewaySourcesOf(policy);
  const apis = listing?.rows ?? [];
  const unknownApiIds = new Set<string>();
  const integrations = await Promise.all(
    apis.map((api) =>
      apiIntegrations(apigateway, api, arn, unknownApiIds).catch(() => {
        unknownApiIds.add(api.id);
        return [];
      }),
    ),
  );

  return apigatewayTriggerRows(
    permissions,
    integrations.flat(),
    apis,
    routeKnowledge(listing, unknownApiIds),
  );
}

async function listStepFunctionsTriggers(
  stepfunctions: StepFunctionsService,
  { name, arn }: FunctionRef,
) {
  const machines = await stepfunctions.listStateMachines();
  const rowsOf = async (machine: string) => {
    const { definition } = await stepfunctions.getStateMachine(machine);
    const states = statesInvoking(definition, name, arn);
    return states.length ? [stateMachineRow(machine, states)] : [];
  };
  const rows = await Promise.all(machines.map((machine) => rowsOf(machine.name).catch(() => [])));

  return rows.flat();
}

// Includes ARNs with a version / alias
export async function listTriggers(
  { lambda, s3, sns, eventbridge, cognito, apigateway, secrets, stepfunctions }: TriggerServices,
  { name, arn }: FunctionRef,
): Promise<TriggerRow[]> {
  const matches = (target: string) => isArnOrQualified(target, arn);
  const rows = await Promise.all([
    listS3Triggers(s3, arn),
    lambda.listMappings({ functionName: name }).then((mappings) => mappings.map(mappingRow)),
    sns.listSubscriptionsOfEndpoint(matches).then((subscriptions) => subscriptions.map(snsRow)),
    eventbridge.listEventSources(matches).then(eventSourceRows),
    cognito.listPoolTriggers(arn).then((triggers) => triggers.map(cognitoRow)),
    secrets.listRotatedSecrets(arn).then((names) => names.map(rotationRow)),
    listApiGatewayTriggers(lambda, apigateway, { name, arn }),
    listStepFunctionsTriggers(stepfunctions, { name, arn }).catch(() => []),
  ]);
  return rows.flat();
}

// Unlike AWS, Floci needs no AddPermission: S3, SQS and DynamoDB invoke the function without a policy
async function streamArnOfTable(dynamodb: TriggerServices["dynamodb"], table: string) {
  const { LatestStreamArn, StreamSpecification } = await dynamodb.getTable(table);
  if (!LatestStreamArn || !StreamSpecification?.StreamEnabled)
    throw new Error(`${table}: ${STREAM_OFF}.`);
  return LatestStreamArn;
}

export async function addTrigger(
  { lambda, s3, dynamodb }: Pick<TriggerServices, "lambda" | "s3" | "dynamodb">,
  { name, arn }: FunctionRef,
  values: AddTriggerInput,
) {
  if (values.source === "s3") {
    const rule: NotificationRule = {
      id: crypto.randomUUID(),
      destination: "lambda",
      arn,
      events: values.events,
      prefix: values.prefix,
      suffix: values.suffix,
    };

    return updateBucketRules(s3, values.bucket, (rules) => {
      const overlap = overlappingRule(rules, rule);
      if (overlap) throw new Error(overlapMessage(overlap));
      return [...rules, rule];
    });
  }

  if (values.source === "dynamodb" || values.source === "kinesis") {
    return lambda.createStreamTrigger({
      ...values,
      functionName: name,
      streamArn:
        values.source === "kinesis"
          ? values.stream
          : await streamArnOfTable(dynamodb, values.table),
      batchSize: Number(values.batchSize),
    });
  }

  return lambda.createQueueTrigger({
    ...values,
    functionName: name,
    batchSize: Number(values.batchSize),
  });
}

export function deleteTrigger(
  { lambda, s3, sns }: Pick<TriggerServices, "lambda" | "s3" | "sns">,
  row: TriggerRow,
  functionName: string,
) {
  if (row.source === "s3")
    return updateBucketRules(s3, row.resource, (rules) =>
      rules.filter((rule) => !sameRule(rule, row.rule!)),
    );

  if (row.source === "sns") return sns.unsubscribe(row.subscriptionArn);
  if (row.source === "apigateway")
    return lambda.removePermissions(functionName, row.statementIds ?? []);
  return lambda.deleteMapping(row.mapping?.UUID);
}
