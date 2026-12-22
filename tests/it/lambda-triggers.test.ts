import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  APIGatewayClient,
  CreateResourceCommand,
  CreateRestApiCommand,
  DeleteRestApiCommand,
  GetResourcesCommand,
  PutIntegrationCommand,
  PutMethodCommand,
} from "@aws-sdk/client-api-gateway";
import {
  ApiGatewayV2Client,
  CreateApiCommand,
  CreateIntegrationCommand,
  CreateRouteCommand,
  DeleteApiCommand,
  DeleteRouteCommand,
} from "@aws-sdk/client-apigatewayv2";
import { CloudWatchLogsClient } from "@aws-sdk/client-cloudwatch-logs";
import { CognitoIdentityProviderClient } from "@aws-sdk/client-cognito-identity-provider";
import { EventBridgeClient } from "@aws-sdk/client-eventbridge";
import {
  AddPermissionCommand,
  DeleteFunctionCommand,
  GetPolicyCommand,
  LambdaClient,
} from "@aws-sdk/client-lambda";
import {
  CreateBucketCommand,
  DeleteBucketCommand,
  GetBucketNotificationConfigurationCommand,
  PutBucketNotificationConfigurationCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { SchedulerClient } from "@aws-sdk/client-scheduler";
import { SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import {
  CreateStateMachineCommand,
  DeleteStateMachineCommand,
  SFNClient,
} from "@aws-sdk/client-sfn";
import { SNSClient } from "@aws-sdk/client-sns";
import { createApiGatewayService, lambdaInvocationUri } from "@localconsole/core/apigateway";
import { createCognitoService } from "@localconsole/core/cognito";
import { createEventBridgeService } from "@localconsole/core/eventbridge";
import {
  DEFAULT_MAPPING_OPTIONS,
  DEFAULT_STARTING_POSITION,
  NO_INVOKE_PERMISSION,
  NO_ROUTE,
  createLambdaService,
  createLambdaTriggersService,
  triggerSchema,
  type TriggerRow,
} from "@localconsole/core/lambda";
import { createLogsService } from "@localconsole/core/logs";
import { S3_CLIENT_OPTIONS, createS3Service } from "@localconsole/core/s3";
import { createSecretsService } from "@localconsole/core/secretsmanager";
import { createSnsService } from "@localconsole/core/sns";
import { createStepFunctionsService } from "@localconsole/core/stepfunctions";
import {
  ACCOUNT_ID,
  AWS_PROXY_URL,
  consoleConfig,
  createTestFunction,
  uniqueName,
  viaConsole,
} from "./helpers.ts";

const ROLE_ARN = `arn:aws:iam::${ACCOUNT_ID}:role/lc-it-sfn`;
const SOURCE = "export const handler = async () => ({ statusCode: 200 });";
const LAMBDA_INVOKE = "arn:aws:states:::lambda:invoke";

const httpFunction = uniqueName("trig-http");
const restFunction = uniqueName("trig-rest");
const httpApiName = uniqueName("trig-http-api");
const restApiName = uniqueName("trig-rest-api");
const arnMachine = uniqueName("trig-sm-arn");
const nameMachine = uniqueName("trig-sm-name");
const bucket = uniqueName("trig-bucket");

let region: string;
let lambda: LambdaClient;
let v1: APIGatewayClient;
let v2: ApiGatewayV2Client;
let sfn: SFNClient;
let s3: S3Client;
let triggers: ReturnType<typeof createLambdaTriggersService>;
let httpArn: string;
let restArn: string;
let httpApiId: string;
let restApiId: string;

const apigatewayRows = (rows: TriggerRow[]) => rows.filter((row) => row.source === "apigateway");
const stepFunctionsRows = (rows: TriggerRow[]) =>
  rows.filter((row) => row.source === "stepfunctions");

beforeAll(async () => {
  ({ region } = await consoleConfig());
  const config = viaConsole(region);
  lambda = new LambdaClient(config);
  v1 = new APIGatewayClient(config);
  v2 = new ApiGatewayV2Client(config);
  sfn = new SFNClient(config);
  s3 = new S3Client({ ...config, ...S3_CLIENT_OPTIONS });
  const lambdaService = createLambdaService(lambda, {
    logs: createLogsService(new CloudWatchLogsClient(config)),
    secrets: createSecretsService(new SecretsManagerClient(config)),
    codeUrl: (location) => location,
  });

  triggers = createLambdaTriggersService({
    lambda: lambdaService,
    s3: createS3Service(s3, { signer: s3, region }),
    sns: createSnsService(new SNSClient(config), { flociUrl: AWS_PROXY_URL, region }),
    eventbridge: createEventBridgeService(
      new EventBridgeClient(config),
      new SchedulerClient(config),
    ),
    cognito: createCognitoService(new CognitoIdentityProviderClient(config)),
    apigateway: createApiGatewayService(v1, { v2, lambda: lambdaService, region }),
    secrets: createSecretsService(new SecretsManagerClient(config)),
    stepfunctions: createStepFunctionsService(sfn, { region }),
  });

  ({ arn: httpArn } = await createTestFunction(lambda, { name: httpFunction, source: SOURCE }));
  ({ arn: restArn } = await createTestFunction(lambda, { name: restFunction, source: SOURCE }));

  ({ ApiId: httpApiId = "" } = await v2.send(
    new CreateApiCommand({ Name: httpApiName, ProtocolType: "HTTP", Target: httpArn }),
  ));
  await lambda.send(
    new AddPermissionCommand({
      FunctionName: httpFunction,
      StatementId: "quick-create",
      Action: "lambda:InvokeFunction",
      Principal: "apigateway.amazonaws.com",
    }),
  );

  ({ id: restApiId = "" } = await v1.send(new CreateRestApiCommand({ name: restApiName })));
  const { items = [] } = await v1.send(new GetResourcesCommand({ restApiId }));
  const { id: resourceId = "" } = await v1.send(
    new CreateResourceCommand({ restApiId, parentId: items[0]?.id, pathPart: "items" }),
  );
  await v1.send(
    new PutMethodCommand({ restApiId, resourceId, httpMethod: "GET", authorizationType: "NONE" }),
  );
  await v1.send(
    new PutIntegrationCommand({
      restApiId,
      resourceId,
      httpMethod: "GET",
      type: "AWS_PROXY",
      integrationHttpMethod: "POST",
      uri: lambdaInvocationUri(region, restArn),
    }),
  );

  await sfn.send(
    new CreateStateMachineCommand({
      name: arnMachine,
      roleArn: ROLE_ARN,
      definition: JSON.stringify({
        StartAt: "Notify",
        States: {
          Notify: {
            Type: "Task",
            Resource: LAMBDA_INVOKE,
            Parameters: { FunctionName: httpArn, "Payload.$": "$" },
            End: true,
          },
        },
      }),
    }),
  );
  await sfn.send(
    new CreateStateMachineCommand({
      name: nameMachine,
      roleArn: ROLE_ARN,
      definition: JSON.stringify({
        StartAt: "Fan out",
        States: {
          "Fan out": {
            Type: "Parallel",
            End: true,
            Branches: [
              {
                StartAt: "Report",
                States: {
                  Report: {
                    Type: "Task",
                    Resource: LAMBDA_INVOKE,
                    Parameters: { FunctionName: restFunction },
                    End: true,
                  },
                },
              },
            ],
          },
        },
      }),
    }),
  );
});

afterAll(async () => {
  const ignore = () => undefined;
  const machineArn = (name: string) =>
    `arn:aws:states:${region}:${ACCOUNT_ID}:stateMachine:${name}`;
  await sfn
    .send(new DeleteStateMachineCommand({ stateMachineArn: machineArn(arnMachine) }))
    .catch(ignore);
  await sfn
    .send(new DeleteStateMachineCommand({ stateMachineArn: machineArn(nameMachine) }))
    .catch(ignore);
  if (httpApiId) await v2.send(new DeleteApiCommand({ ApiId: httpApiId })).catch(ignore);
  if (restApiId) await v1.send(new DeleteRestApiCommand({ restApiId })).catch(ignore);
  await s3
    .send(
      new PutBucketNotificationConfigurationCommand({
        Bucket: bucket,
        NotificationConfiguration: {},
      }),
    )
    .catch(ignore);
  await s3.send(new DeleteBucketCommand({ Bucket: bucket })).catch(ignore);
  for (const FunctionName of [httpFunction, restFunction])
    await lambda.send(new DeleteFunctionCommand({ FunctionName })).catch(ignore);
});

describe("Lambda Triggers", () => {
  it("shows a quick-created HTTP API once, merged with its permission without a source ARN", async () => {
    const rows = await triggers.listTriggers({ name: httpFunction, arn: httpArn });

    expect(apigatewayRows(rows)).toEqual([
      expect.objectContaining({ resource: httpApiName, details: "$default", warning: undefined }),
    ]);
  });

  it("shows a REST method that calls the function, warning that it has no permission", async () => {
    const rows = await triggers.listTriggers({ name: restFunction, arn: restArn });

    expect(apigatewayRows(rows)).toEqual([
      expect.objectContaining({
        resource: restApiName,
        details: "GET /items",
        warning: NO_INVOKE_PERMISSION,
      }),
    ]);
  });

  it("shows state machines whose Task calls the function by ARN or by name", async () => {
    const [byArn, byName] = await Promise.all([
      triggers.listTriggers({ name: httpFunction, arn: httpArn }),
      triggers.listTriggers({ name: restFunction, arn: restArn }),
    ]);

    expect(stepFunctionsRows(byArn)).toEqual([
      expect.objectContaining({ resource: arnMachine, details: "Notify" }),
    ]);
    expect(stepFunctionsRows(byName)).toEqual([
      expect.objectContaining({ resource: nameMachine, details: "Report" }),
    ]);
  });

  it("shows a deleted HTTP route as permission only and deletes every statement", async () => {
    const statementIds = ["gone-any-stage", "gone-test-invoke"];
    const { IntegrationId } = await v2.send(
      new CreateIntegrationCommand({
        ApiId: httpApiId,
        IntegrationType: "AWS_PROXY",
        IntegrationUri: httpArn,
        PayloadFormatVersion: "2.0",
      }),
    );
    const { RouteId } = await v2.send(
      new CreateRouteCommand({
        ApiId: httpApiId,
        RouteKey: "GET /gone",
        Target: `integrations/${IntegrationId}`,
      }),
    );
    for (const [index, stage] of ["*", "test-invoke-stage"].entries()) {
      await lambda.send(
        new AddPermissionCommand({
          FunctionName: httpFunction,
          StatementId: statementIds[index],
          Action: "lambda:InvokeFunction",
          Principal: "apigateway.amazonaws.com",
          SourceArn: `arn:aws:execute-api:${region}:${ACCOUNT_ID}:${httpApiId}/${stage}/GET/gone`,
        }),
      );
    }
    await v2.send(new DeleteRouteCommand({ ApiId: httpApiId, RouteId }));
    const fn = { name: httpFunction, arn: httpArn };
    const goneRow = async () =>
      apigatewayRows(await triggers.listTriggers(fn)).find((row) => row.details === "GET /gone");

    const row = await goneRow();
    expect(row).toMatchObject({ warning: NO_ROUTE, statementIds });
    await triggers.deleteTrigger(row!, httpFunction);

    const { Policy = "" } = await lambda.send(new GetPolicyCommand({ FunctionName: httpFunction }));
    for (const statementId of statementIds) expect(Policy).not.toContain(statementId);
    expect(await goneRow()).toBeUndefined();
    expect(apigatewayRows(await triggers.listTriggers(fn))).toEqual([
      expect.objectContaining({ details: "$default" }),
    ]);
  });

  it("keeps an S3 trigger's id when another one on the bucket is deleted", async () => {
    await s3.send(new CreateBucketCommand({ Bucket: bucket }));
    const fn = { name: restFunction, arn: restArn };
    const s3Trigger = (prefix: string) =>
      triggerSchema.parse({
        source: "s3",
        bucket,
        events: ["s3:ObjectCreated:*"],
        prefix,
        suffix: "",
        queueArn: "",
        table: "",
        stream: "",
        startingPosition: DEFAULT_STARTING_POSITION,
        batchSize: "10",
        enabled: true,
        ...DEFAULT_MAPPING_OPTIONS,
      });
    const s3Rows = async () =>
      (await triggers.listTriggers(fn)).filter((row) => row.resource === bucket);
    await triggers.addTrigger(fn, s3Trigger("first/"));
    await triggers.addTrigger(fn, s3Trigger("second/"));
    const { LambdaFunctionConfigurations = [] } = await s3.send(
      new GetBucketNotificationConfigurationCommand({ Bucket: bucket }),
    );
    const ids = LambdaFunctionConfigurations.map((rule) => rule.Id);
    expect(ids.every(Boolean)).toBe(true);
    expect(new Set(ids).size).toBe(2);
    const [first, second] = await s3Rows();
    expect([first.id, second.id]).toEqual(ids.map((id) => `s3:${bucket}:${id}`));

    await triggers.deleteTrigger(first, restFunction);
    expect((await s3Rows()).map((row) => row.id)).toEqual([second.id]);
    await triggers.deleteTrigger(second, restFunction);
    expect(await s3Rows()).toEqual([]);
  });
});
