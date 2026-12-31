import { readFileSync } from "node:fs";
import { connect } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  CreateMultipartUploadCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import {
  CognitoIdentityProviderClient,
  CreateUserPoolCommand,
  DeleteUserPoolCommand,
} from "@aws-sdk/client-cognito-identity-provider";
import { PutVectorsCommand, S3VectorsClient } from "@aws-sdk/client-s3vectors";
import { GetQueueAttributesCommand, GetQueueUrlCommand, SQSClient } from "@aws-sdk/client-sqs";
import { DeleteEmailIdentityCommand, SendEmailCommand, SESv2Client } from "@aws-sdk/client-sesv2";
import {
  AddPermissionCommand,
  DeleteEventSourceMappingCommand,
  DeleteFunctionCommand,
  GetPolicyCommand,
  LambdaClient,
  ListEventSourceMappingsCommand,
} from "@aws-sdk/client-lambda";
import {
  CloudWatchLogsClient,
  DeleteLogGroupCommand,
  CreateLogGroupCommand,
  CreateLogStreamCommand,
  DescribeLogGroupsCommand,
  DescribeSubscriptionFiltersCommand,
  FilterLogEventsCommand,
  PutLogEventsCommand,
  PutSubscriptionFilterCommand,
} from "@aws-sdk/client-cloudwatch-logs";
import { DescribeParametersCommand, PutParameterCommand, SSMClient } from "@aws-sdk/client-ssm";
import {
  APIGatewayClient,
  GetIntegrationCommand,
  PutIntegrationCommand,
  PutMethodCommand,
} from "@aws-sdk/client-api-gateway";
import {
  ApiGatewayV2Client,
  CreateIntegrationCommand,
  CreateRouteCommand,
  GetIntegrationCommand as GetHttpIntegrationCommand,
} from "@aws-sdk/client-apigatewayv2";
import {
  CreateStateMachineCommand,
  DeleteStateMachineCommand,
  SFNClient,
} from "@aws-sdk/client-sfn";
import {
  type AttributeValue,
  CreateTableCommand,
  DeleteTableCommand,
  DescribeTableCommand,
  DynamoDBClient,
  PutItemCommand,
} from "@aws-sdk/client-dynamodb";
import {
  CreateClusterCommand,
  DeleteClusterCommand,
  DeregisterTaskDefinitionCommand,
  ECSClient,
  RegisterTaskDefinitionCommand,
} from "@aws-sdk/client-ecs";
import { CreateKeyCommand, KMSClient, ScheduleKeyDeletionCommand } from "@aws-sdk/client-kms";
import { DescribeSecretCommand, SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import {
  clientIdTakenError,
  DOMAIN_EXISTS_ERROR,
  attributeLockedError,
  mappingAttributeInvalidError,
  userNotWaitingError,
} from "@localconsole/core/cognito";
import { QUERY_ALERTS, STARTER_SCHEMA } from "@localconsole/core/appsync";
import { ORIGIN_TYPE_LOCKED } from "@localconsole/core/cloudfront";
import { BINARY_KEY_REASON } from "@localconsole/core/dynamodb";
import { newTaskDefinitionText } from "@localconsole/core/ecs";
import { DEFAULT_BUS_DELETE_MESSAGE, SELF_TARGET_MESSAGE } from "@localconsole/core/eventbridge";
import {
  AUTHORIZER_TYPE_LOCKED,
  authorizerTypesMessage,
  CONNECT_ONLY_AUTHORIZER,
  HAS_CHILDREN_REASON,
} from "@localconsole/core/apigateway";
import { CANCEL_DELETION_NOTE, KEY_STATES } from "@localconsole/core/kms";
import { ALREADY_TRIGGERED } from "@localconsole/core/lambda";
import { isFlociNoteShown } from "@localconsole/core/shared";
import { lockKeyOf } from "@localconsole/core/terraform";
import {
  FIFO_QUEUE_NEEDS_FIFO_TOPIC,
  FIFO_TOPIC_SQS_ONLY,
  FILTER_SCOPE_NEEDS_POLICY,
  LOCAL_URL_WARNING,
} from "@localconsole/core/sns";
import {
  ACCOUNT_ID,
  CONSOLE_URL,
  FUNCTION_TIMEOUT_SECONDS,
  ROTATION_LAMBDA_SOURCE,
  consoleConfig,
  createTestFunction,
  deleteMails,
  idTokenOfNewUser,
  uniqueName,
  viaConsole,
  waitFor,
  flociVersion,
} from "./helpers.ts";

// 2025 protocol client: the SDK serves it on the stateless path
const PROTOCOL_VERSION = "2025-06-18";
const MODERN_PROTOCOL_VERSION = "2026-07-28";
const MODERN_META = {
  "io.modelcontextprotocol/protocolVersion": MODERN_PROTOCOL_VERSION,
  "io.modelcontextprotocol/clientInfo": { name: "it", version: "1" },
  "io.modelcontextprotocol/clientCapabilities": {},
};
const LONG_HTML_LENGTH = 25_000;
const MAX_TEXT_CHARS = 20_000;
const MAX_FILE_BYTES = 15_000;
const PNG_BYTES = 20_000;
const BYTE_VALUES = 256;
const POLL_TIMEOUT_MS = 30_000;
const FILTER_PREFIX = "in/";
const FILTER_SUFFIX = ".json";
const MISSED_PREFIX_KEY = "out/order.json";
const MISSED_SUFFIX_KEY = "in/order.txt";
const MATCHING_KEY = "in/match.json";
const BROKEN_PREFIX = "a/";
const NEXT_PREFIX = "b/";
const ALL_SERVICES = "?services=all";
const SSM_QUERY = "?services=ssm";
const LOGS_QUERY = "?services=logs";
const STEPFUNCTIONS_QUERY = "?services=stepfunctions";
const DOCDB_QUERY = "?services=docdb";
const EC2_QUERY = "?services=ec2";
const CFN_QUERY = "?services=cloudformation";
const SECRETS_QUERY = "?services=secretsmanager";
const RDS_QUERY = "?services=rds";
const KINESIS_QUERY = "?services=kinesis,lambda";
const KMS_QUERY = "?services=kms";
const S3VECTORS_QUERY = "?services=s3vectors";
const APIGATEWAY_QUERY = "?services=apigateway";
const LAMBDA_REPLY = "from-mcp-apigw";
const ALLOW_TOKEN = "allow";
const AUTHORIZER_SOURCE = `export const handler = async (event) => ({
  principalId: "user",
  policyDocument: {
    Version: "2012-10-17",
    Statement: [{
      Action: "execute-api:Invoke",
      Effect: event.authorizationToken === "${ALLOW_TOKEN}" ? "Allow" : "Deny",
      Resource: event.methodArn,
    }],
  },
});`;
const UNAUTHORIZED = 401;
const EVENTBRIDGE_QUERY = "?services=eventbridge,sqs";
const COGNITO_QUERY = "?services=cognito,lambda";
const ECS_QUERY = "?services=ecs";
const ECS_LOG_LINE = "from-mcp";
const ECS_INACTIVE_MESSAGE = "must be INACTIVE before deletion";
const ELASTICACHE_QUERY = "?services=elasticache";
const CLOUDFRONT_QUERY = "?services=cloudfront,s3";
const CLOUDFRONT_PAGE = "<h1>from-mcp</h1>";
const MQ_QUERY = "?services=mq,logs";
const APPSYNC_QUERY = "?services=appsync,dynamodb";
const APPSYNC_RESPONSE = "export function response(ctx) { return ctx.result; }";
const APPSYNC_PUT_ITEM = `import { util } from "@aws-appsync/utils";
export function request(ctx) {
  return {
    operation: "PutItem",
    key: util.dynamodb.toMapValues({ id: ctx.args.id }),
    attributeValues: util.dynamodb.toMapValues({ title: ctx.args.title }),
  };
}
${APPSYNC_RESPONSE}`;
const appsyncStep = (text: string) =>
  `export function request(ctx) { return { payload: "${text}" }; }\n${APPSYNC_RESPONSE}`;
const ELASTICACHE_KEY_COUNT = 60;
const ELASTICACHE_LIST_LENGTH = 120;
const ELASTICACHE_PAGE = 50;
const COGNITO_TEMP_PASSWORD = "Temp#12345";
const COGNITO_NEW_PASSWORD = "Passw0rd#2026";
const NEW_PASSWORD_CHALLENGE = "NEW_PASSWORD_REQUIRED";
const USER_DISABLED_MESSAGE = "User is disabled.";
const NO_DELIVERY_WAIT_MS = 3_000;
const SCHEDULE_DELIVERY_TIMEOUT_MS = 120_000;
const SCHEDULE_POLL_INTERVAL_MS = 5_000;
const SCHEDULE_TEST_TIMEOUT_MS = 150_000;
const DEFAULT_GROUP_REFUSED =
  /Cannot delete the default schedule group|cannot be performed on schedule group default/;
const BUSYBOX = "public.ecr.aws/docker/library/busybox:latest";
const DOCDB_TIMEOUT_MS = 180_000;
const EC2_LIFECYCLE_TIMEOUT_MS = 600_000;
const SFN_ROLE_ARN = `arn:aws:iam::${ACCOUNT_ID}:role/lc-it-sfn`;
const LAMBDA_INVOKE = "arn:aws:states:::lambda:invoke";
const WAIT_SECONDS = 20;
const INPUT_TOO_LARGE_BYTES = 257 * 1024;
const PAGE_SIZE = 50;
const STREAM_EVENTS = 120;
const PARAMETER_TOO_LARGE = 4097;
const SMS_NUMBER = "+15555550100";
const ORDER_POLICY = '{"type":["order"]}';

interface ToolResult {
  isError?: boolean;
  content: { type: string; text: string }[];
  structuredContent?: Record<string, any>;
}

let requestId = 0;

async function rpc(method: string, params: object, query = "") {
  const response = await fetch(`${CONSOLE_URL}/mcp${query}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": PROTOCOL_VERSION,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++requestId, method, params }),
  });
  const text = await response.text();
  const data = text.split("\n").find((line) => line.startsWith("data: "));
  return JSON.parse(data ? data.slice("data: ".length) : text);
}

const toolNames = async (query = "") =>
  ((await rpc("tools/list", {}, query)).result.tools as { name: string }[]).map(
    (tool) => tool.name,
  );

async function call(name: string, args: object = {}, query = ""): Promise<ToolResult> {
  const body = await rpc("tools/call", { name, arguments: args }, query);
  return body.result ?? { isError: true, content: [{ type: "text", text: body.error.message }] };
}

async function modernRpc(
  method: string,
  params: { name?: string; arguments?: object } = {},
  query = "",
) {
  const response = await fetch(`${CONSOLE_URL}/mcp${query}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": MODERN_PROTOCOL_VERSION,
      "mcp-method": method,
      ...(params.name && { "mcp-name": params.name }),
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: ++requestId,
      method,
      params: { ...params, _meta: MODERN_META },
    }),
  });
  return response.json();
}

async function modernData(name: string, args: object = {}, query = "") {
  const { result } = await modernRpc("tools/call", { name, arguments: args }, query);
  expect(result.isError, result.content[0]?.text).toBeFalsy();
  return result.structuredContent;
}

async function data(name: string, args: object = {}, query = "") {
  const result = await call(name, args, query);
  expect(result.isError, result.content[0]?.text).toBeFalsy();
  return result.structuredContent!;
}

let region: string;

beforeAll(async () => {
  region = (await consoleConfig()).region;
});

describe("tools/list", () => {
  it("has every tool of the first batch, without reset", async () => {
    const names = await toolNames();
    expect(names).toHaveLength(1 + 11 + 15 + 19 + 9 + 2 + 3 + 5 + 2);
    expect(names).toContain("floci_read_status");
    expect(names).not.toContain("floci_reset_data");
  });

  it("keeps only read tools with read_only=true", async () => {
    expect(await toolNames("?read_only=true")).toEqual([
      "floci_read_status",
      "sqs_read_queue",
      "sqs_peek_message",
      "ses_read_email",
      "ses_read_identity",
      "ses_read_template",
      "ses_read_configuration_set",
      "s3_read_bucket",
      "s3_read_object",
      "s3_get_object",
      "lambda_read_function",
      "dynamodb_read_table",
      "dynamodb_read_item",
      "terraform_read_state",
    ]);
  });

  it("refuses a write tool that read_only=true left out", async () => {
    const result = await call("sqs_delete_queue", { queues: ["x"] }, "?read_only=true");
    expect(result.isError).toBe(true);
  });
});

describe("initialize", () => {
  it("tells the agent which groups are on and how to turn the others on", async () => {
    const { result } = await rpc(
      "initialize",
      {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: "it", version: "1" },
      },
      "?services=sqs&read_only=true",
    );
    expect(result.instructions).toContain("Tool groups on: sqs.");
    expect(result.instructions).toContain("?services=<group>,<group>");
    expect(result.instructions).toContain("Read-only: writes are off");
    expect(result.instructions.length).toBeLessThan(600);
  });
});

describe("floci", () => {
  it("reads Floci status", async () => {
    const status = await data("floci_read_status");
    expect(status.services).toBeUndefined();
    expect(status.runningServices).toBeGreaterThan(0);
    for (const group of ["sqs", "ses", "s3", "lambda", "sns", "dynamodb"])
      expect(status.groups[group], group).toBe("running");
    expect(status.consoleUrl).toBe(`${CONSOLE_URL}/`);
  });
});

describe("SQS lifecycle", () => {
  const name = uniqueName("mcp");
  const sqs = () => new SQSClient(viaConsole(region));

  const afterLegacy: string[] = [];

  afterAll(() => call("sqs_delete_queue", { queues: [name, ...afterLegacy] }));

  it("creates a queue and returns the same queue the console reads", async () => {
    const created = await data("sqs_create_queue", { queue: name });
    expect(created.consoleUrl).toBe(`${CONSOLE_URL}/sqs/queues/${name}`);

    const { QueueUrl } = await sqs().send(new GetQueueUrlCommand({ QueueName: name }));
    const { Attributes } = await sqs().send(
      new GetQueueAttributesCommand({ QueueUrl, AttributeNames: ["All"] }),
    );
    const queue = await data("sqs_read_queue", { method: "get", queue: name });
    expect(queue).toMatchObject({
      name,
      url: QueueUrl,
      arn: Attributes!.QueueArn,
      fifo: false,
      settings: { visibilityTimeout: Number(Attributes!.VisibilityTimeout) },
    });
  });

  it("sends, peeks, polls and deletes a message", async () => {
    const { messageId } = await data("sqs_send_message", { queue: name, body: "hello from mcp" });
    const peeked = await data("sqs_peek_message", { queue: name });
    expect(peeked.items.map((message: { messageId: string }) => message.messageId)).toContain(
      messageId,
    );

    const { messages } = await data("sqs_poll_message", { queue: name });
    expect(messages[0]).toMatchObject({ messageId, body: "hello from mcp" });
    const deleted = await data("sqs_delete_message", {
      queue: name,
      messages: [{ messageId, receiptHandle: messages[0].receiptHandle }],
    });
    expect(deleted.count).toBe(1);
  });

  it("sends a message with attributes and a delay", async () => {
    const { messageId } = await data("sqs_send_message", {
      queue: name,
      body: "with attributes",
      delay: 1,
      attributes: { type: "paid", amount: 5 },
    });

    const { messages } = await waitFor("the delayed message", async () => {
      const found = await data("sqs_poll_message", { queue: name });
      return found.messages.length ? found : undefined;
    });
    expect(messages[0]).toMatchObject({ messageId, attributes: { type: "paid", amount: "5" } });
    await data("sqs_delete_message", { queue: name, messages });
  });

  it("updates settings, purges and deletes the queue", async () => {
    const updated = await data("sqs_update_queue", {
      queue: name,
      settings: { visibilityTimeout: 45 },
    });
    expect(updated.settings.visibilityTimeout).toBe(45);

    await data("sqs_send_message", { queue: name, body: "to purge" });
    await data("sqs_purge_queue", { queue: name });
    await data("sqs_delete_queue", { queues: [name] });

    const missing = await call("sqs_read_queue", { method: "get", queue: name });
    expect(missing.isError).toBe(true);
    expect(missing.content[0].text).toBe(`Queue ${name} not found.`);
  });

  it("says existed for a queue that exists, and keeps the old input names working", async () => {
    const legacy = uniqueName("mcp");
    afterLegacy.push(legacy);

    const first = await data("sqs_create_queue", { name: legacy });
    expect(first.created).toEqual(expect.any(String));
    expect(first).not.toHaveProperty("existed");
    const again = await data("sqs_create_queue", { queue: legacy });
    expect(again).toMatchObject({ existed: true, name: legacy });
    expect(again.created).toEqual(expect.any(String));
    expect(again.message).toContain("already exists; its settings were not changed");

    const queue = await data("sqs_read_queue", { method: "get", name: legacy });
    expect(queue.name).toBe(legacy);
    await data("sqs_purge_queue", { name: legacy });
    expect((await data("sqs_delete_queue", { names: [legacy] })).count).toBe(1);
  });
});

describe("SES lifecycle", () => {
  const sender = `${uniqueName("mcp")}@example.com`;
  const ses = () => new SESv2Client(viaConsole(region));

  afterAll(async () => {
    await deleteMails((mail) => mail.Source === sender);
    await ses()
      .send(new DeleteEmailIdentityCommand({ EmailIdentity: sender }))
      .catch(() => undefined);
  });

  it("reads a long email an app sent, cut with a link to the console", async () => {
    await data("ses_create_identity", { identity: sender });
    const identity = await data("ses_read_identity", { method: "get", identity: sender });
    expect(identity.identity).toBe(sender);

    await ses().send(
      new SendEmailCommand({
        FromEmailAddress: sender,
        Destination: { ToAddresses: ["to@example.com"] },
        Content: {
          Simple: {
            Subject: { Data: "long mail" },
            Body: { Html: { Data: `<p>${"a".repeat(LONG_HTML_LENGTH)}</p>` } },
          },
        },
      }),
    );

    const list = await data("ses_read_email", { method: "list", search: sender });
    expect(list.items).toHaveLength(1);
    const id = list.items[0].id;
    expect(list.items[0]).not.toHaveProperty("Body");

    const email = await data("ses_read_email", { method: "get", id });
    expect(email.subject).toBe("long mail");
    expect(email.html.text).toHaveLength(MAX_TEXT_CHARS);
    expect(email.html.truncated).toBe(true);
    expect(email.consoleUrl).toBe(`${CONSOLE_URL}/ses/mailbox?email=${id}`);

    await data("ses_delete_email", { id });
    expect((await data("ses_read_email", { method: "list", search: sender })).items).toEqual([]);
  });

  it("says when an identity doesn't exist, then deletes the real one", async () => {
    const missing = await call("ses_read_identity", {
      method: "get",
      identity: "nobody@example.com",
    });
    expect(missing.isError).toBe(true);
    expect(missing.content[0].text).toContain("doesn't exist");

    expect((await data("ses_delete_identity", { identities: [sender] })).count).toBe(1);
  });

  it("keeps the old input names working", async () => {
    const legacy = `${uniqueName("mcp")}@example.com`;

    await data("ses_create_identity", { email: legacy });
    const identity = await data("ses_read_identity", { method: "get", name: legacy });
    expect(identity.identity).toBe(legacy);
    expect((await data("ses_delete_identity", { names: [legacy] })).count).toBe(1);
  });
});

describe("S3 lifecycle", () => {
  const bucket = uniqueName("mcp");
  const queue = uniqueName("mcp-s3");
  const s3 = () => new S3Client({ ...viaConsole(region), forcePathStyle: true });
  const tooLarge = `File is too large for MCP, use the console: ${CONSOLE_URL}/s3/buckets/${bucket}/object?key=big.bin`;
  const jsonBody = JSON.stringify({ order: 1 });
  let queueArn: string;
  let ruleId: string;

  afterAll(async () => {
    await call("s3_delete_bucket", { bucket, emptyFirst: true });
    await call("sqs_delete_queue", { queues: [queue] });
  });

  it("runs the S3 → SQS loop", async () => {
    await data("s3_create_bucket", { bucket });
    await data("sqs_create_queue", { queue });
    queueArn = (await data("sqs_read_queue", { method: "get", queue })).arn;
    ({ id: ruleId } = await data("s3_create_notification", {
      bucket,
      destination: "sqs",
      target: queue,
    }));
    expect(ruleId).not.toBe(queueArn);
    await data("s3_put_object", {
      bucket,
      key: "in/order.json",
      contentBase64: Buffer.from(jsonBody).toString("base64"),
      contentType: "application/json",
    });

    await expect
      .poll(
        async () =>
          (await data("sqs_peek_message", { queue })).items.some(
            (message: { body: string }) =>
              message.body.includes("ObjectCreated:Put") && message.body.includes("in/order.json"),
          ),
        { timeout: POLL_TIMEOUT_MS },
      )
      .toBe(true);

    const object = await data("s3_get_object", { bucket, key: "in/order.json" });
    expect(object.text).toBe(jsonBody);
  });

  it("round-trips binary bytes", async () => {
    const bytes = Buffer.from(Array.from({ length: BYTE_VALUES }, (_, index) => index));
    await data("s3_put_object", {
      bucket,
      key: "bytes.bin",
      contentBase64: bytes.toString("base64"),
      contentType: "application/octet-stream",
    });
    const object = await data("s3_get_object", { bucket, key: "bytes.bin" });
    expect(Buffer.from(object.base64, "base64").equals(bytes)).toBe(true);
  });

  it("enforces the file limit both ways", async () => {
    const put = (size: number) =>
      call("s3_put_object", {
        bucket,
        key: "limit.bin",
        contentBase64: Buffer.alloc(size).toString("base64"),
        contentType: "application/octet-stream",
      });
    expect((await put(MAX_FILE_BYTES)).isError).toBeFalsy();
    const over = await put(MAX_FILE_BYTES + 1);
    expect(over.isError).toBe(true);
    expect(over.content[0].text).toBe(
      `File is too large for MCP, use the console: ${CONSOLE_URL}/s3/buckets/${bucket}/upload`,
    );

    await s3().send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: "big.bin",
        Body: Buffer.alloc(MAX_FILE_BYTES + 1),
        ContentType: "application/octet-stream",
      }),
    );
    const big = await call("s3_get_object", { bucket, key: "big.bin" });
    expect(big.isError).toBe(true);
    expect(big.content[0].text).toBe(tooLarge);
  });

  it("refuses an image over the file limit as text", async () => {
    await s3().send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: "big.png",
        Body: Buffer.alloc(PNG_BYTES),
        ContentType: "image/png",
      }),
    );
    const result = await call("s3_get_object", { bucket, key: "big.png" });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(
      `File is too large for MCP, use the console: ${CONSOLE_URL}/s3/buckets/${bucket}/object?key=big.png`,
    );
    expect(result.structuredContent?.text).toBeUndefined();
  });

  it("says which object is missing", async () => {
    const result = await call("s3_get_object", { bucket, key: "nope.json" });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(`Object nope.json doesn't exist in bucket ${bucket}.`);
  });

  it("refuses an overlapping notification", async () => {
    const result = await call("s3_create_notification", {
      bucket,
      destination: "sqs",
      target: queueArn,
    });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toMatch(/Overlaps/);
  });

  it("asks for an input instead of saying Choose, as a form would", async () => {
    const noEvents = await call("s3_create_notification", {
      bucket,
      destination: "sqs",
      target: queueArn,
      events: [],
    });
    expect(noEvents.content[0].text).toContain("events: Send a valid value for events.");
    const noBucket = await call(
      "cloudfront_create_distribution",
      { bucket: "" },
      "?services=cloudfront",
    );
    expect(noBucket.content[0].text).toContain("bucket: Send a valid value for bucket.");
  });

  it("deletes a notification by its generated id and refuses an unknown id", async () => {
    await data("s3_delete_notification", { bucket, id: ruleId });
    expect((await data("s3_read_bucket", { method: "notifications", bucket })).rules).toEqual([]);
    const again = await call("s3_delete_notification", { bucket, id: ruleId });
    expect(again.isError).toBe(true);
    expect(again.content[0].text).toBe(`Notification ${ruleId} doesn't exist.`);
  });

  it("deletes a folder key with everything under it", async () => {
    for (const key of ["in/a.json", "in/b.json"])
      await data("s3_put_object", {
        bucket,
        key,
        contentBase64: Buffer.from("{}").toString("base64"),
      });
    const deleted = await data("s3_delete_object", { bucket, objects: [{ key: "in/" }] });
    expect(deleted.count).toBeGreaterThanOrEqual(2);
    const listing = await data("s3_read_object", { method: "list", bucket, prefix: "in/" });
    expect(listing.items).toEqual([]);
  });

  it("deletes the bucket", async () => {
    await data("s3_delete_bucket", { bucket, emptyFirst: true });
    expect((await call("s3_read_bucket", { method: "get", bucket })).isError).toBe(true);
  });
});

describe("S3 notification filter", () => {
  const bucket = uniqueName("mcp-flt");
  const queue = uniqueName("mcp-flt");

  afterAll(async () => {
    await call("s3_delete_bucket", { bucket, emptyFirst: true });
    await call("sqs_delete_queue", { queues: [queue] });
  });

  it("keeps a key that misses the prefix or the suffix out of the queue", async () => {
    await data("s3_create_bucket", { bucket });
    await data("sqs_create_queue", { queue });
    const { arn } = await data("sqs_read_queue", { method: "get", queue });
    await data("s3_create_notification", {
      bucket,
      destination: "sqs",
      target: arn,
      prefix: FILTER_PREFIX,
      suffix: FILTER_SUFFIX,
    });
    for (const key of [MISSED_PREFIX_KEY, MISSED_SUFFIX_KEY, MATCHING_KEY])
      await data("s3_put_object", {
        bucket,
        key,
        contentBase64: Buffer.from("{}").toString("base64"),
      });

    const bodies = async (): Promise<string[]> =>
      (await data("sqs_peek_message", { queue })).items.map(
        (message: { body: string }) => message.body,
      );
    await expect
      .poll(async () => (await bodies()).some((body) => body.includes(MATCHING_KEY)), {
        timeout: POLL_TIMEOUT_MS,
      })
      .toBe(true);

    const all = (await bodies()).join("\n");
    expect(all).not.toContain(MISSED_PREFIX_KEY);
    expect(all).not.toContain(MISSED_SUFFIX_KEY);
  });
});

describe("S3 notification with a missing target", () => {
  const bucket = uniqueName("mcp-brk");
  const queue = uniqueName("mcp-brk");
  const nextQueue = uniqueName("mcp-brk");

  afterAll(async () => {
    await call("s3_delete_bucket", { bucket, emptyFirst: true });
    for (const name of [queue, nextQueue]) await call("sqs_delete_queue", { queues: [name] });
  });

  it("refuses a new rule until the broken rule is deleted", async () => {
    await data("s3_create_bucket", { bucket });
    await data("sqs_create_queue", { queue });
    await data("sqs_create_queue", { queue: nextQueue });
    const { arn } = await data("sqs_read_queue", { method: "get", queue });
    const next = await data("sqs_read_queue", { method: "get", queue: nextQueue });
    const { id } = await data("s3_create_notification", {
      bucket,
      destination: "sqs",
      target: arn,
      prefix: BROKEN_PREFIX,
    });
    await data("sqs_delete_queue", { queues: [queue] });

    const refused = await call("s3_create_notification", {
      bucket,
      destination: "sqs",
      target: next.arn,
      prefix: NEXT_PREFIX,
    });
    expect(refused.isError).toBe(true);
    expect(refused.content[0].text).toBe(
      "InvalidArgument: Unable to validate the following destination configurations",
    );

    expect(await data("s3_delete_notification", { bucket, id })).toMatchObject({ removed: 1 });
    await data("s3_create_notification", {
      bucket,
      destination: "sqs",
      target: next.arn,
      prefix: NEXT_PREFIX,
    });
  });
});

describe("S3 versioning", () => {
  const bucket = uniqueName("mcp-ver");
  const key = "versions/a.txt";

  afterAll(async () => {
    await call("s3_delete_bucket", { bucket, emptyFirst: true });
  });

  it("enables versioning, keeps two versions and suspends", async () => {
    await data("s3_create_bucket", { bucket });
    await data("s3_update_bucket", { bucket, versioning: { status: "Enabled" } });
    expect((await data("s3_read_bucket", { method: "get", bucket })).versioning).toBe("Enabled");

    await data("s3_put_object", { bucket, key, contentBase64: "djE=" });
    await data("s3_put_object", { bucket, key, contentBase64: "djI=" });
    const listing = await data("s3_read_object", {
      method: "list",
      bucket,
      prefix: "versions/",
      showVersions: true,
    });
    expect(listing.items.filter((row: { key: string }) => row.key === key)).toHaveLength(2);

    await data("s3_update_bucket", { bucket, versioning: { status: "Suspended" } });
    expect((await data("s3_read_bucket", { method: "get", bucket })).versioning).toBe("Suspended");
  });
});

describe("S3 to Lambda notification", () => {
  const bucket = uniqueName("mcp-lmb");
  const functionName = uniqueName("mcp-lmb");
  const logGroupName = `/aws/lambda/${functionName}`;
  const objectKey = `${uniqueName("obj")}.txt`;
  const invokedMarker = "LC_IT_S3_EVENT";
  const source = `
export const handler = async (event) => {
  console.log("${invokedMarker}", JSON.stringify(event));
  return { ok: true };
};`;
  let lambda: LambdaClient;
  let logs: CloudWatchLogsClient;

  const functionLogs = async () =>
    (
      (
        await logs.send(
          new FilterLogEventsCommand({
            logGroupName,
            filterPattern: invokedMarker,
          }),
        )
      ).events ?? []
    )
      .map((entry) => entry.message ?? "")
      .join("\n");

  beforeAll(() => {
    lambda = new LambdaClient(viaConsole(region));
    logs = new CloudWatchLogsClient(viaConsole(region));
  });

  afterAll(async () => {
    await call("s3_delete_bucket", { bucket, emptyFirst: true });
    await lambda.send(new DeleteFunctionCommand({ FunctionName: functionName })).catch(() => {});
    await logs.send(new DeleteLogGroupCommand({ logGroupName })).catch(() => {});
  });

  it("invokes the function for the key of the put object without lambda:AddPermission", async () => {
    const { arn } = await createTestFunction(lambda, {
      name: functionName,
      source,
      timeout: FUNCTION_TIMEOUT_SECONDS,
    });
    await data("s3_create_bucket", { bucket });
    await data("s3_create_notification", { bucket, destination: "lambda", target: arn });
    await data("s3_put_object", {
      bucket,
      key: objectKey,
      contentBase64: Buffer.from("{}").toString("base64"),
    });

    const logged = await waitFor("the function to log the object key", async () => {
      const found = await functionLogs();
      return found.includes(objectKey) ? found : undefined;
    });
    expect(logged).toContain("ObjectCreated:Put");
    await expect(
      lambda.send(new GetPolicyCommand({ FunctionName: functionName })),
    ).rejects.toMatchObject({ $metadata: { httpStatusCode: 404 } });
  });
});

describe("S3 create folder", () => {
  const bucket = uniqueName("mcp-fld");

  afterAll(async () => {
    await call("s3_delete_bucket", { bucket, emptyFirst: true });
  });

  it("creates a folder that the listing shows and refuses a bad name", async () => {
    await data("s3_create_bucket", { bucket });
    const created = await data("s3_create_folder", { bucket, prefix: "in/", folder: "2026" });
    expect(created.key).toBe("in/2026/");
    const listing = await data("s3_read_object", { method: "list", bucket, prefix: "in/" });
    expect(listing.items).toHaveLength(1);

    const refused = await call("s3_create_folder", { bucket, folder: "a/b" });
    expect(refused.isError).toBe(true);
    expect(refused.content[0].text).toContain(`Names can't contain "/".`);
  });
});

describe("S3 object update", () => {
  const bucket = uniqueName("mcp-upd");
  const key = "notes/a.txt";
  const body = "hello";

  afterAll(async () => {
    await call("s3_delete_bucket", { bucket, emptyFirst: true });
  });

  it("updates tags, then contentType and metadata, one without losing the other", async () => {
    await data("s3_create_bucket", { bucket });
    await data("s3_put_object", {
      bucket,
      key,
      contentBase64: Buffer.from(body).toString("base64"),
      contentType: "text/plain",
    });
    const read = () => data("s3_read_object", { method: "get", bucket, key });

    await data("s3_update_object", { bucket, key, tags: [{ key: "env", value: "dev" }] });
    expect(await read()).toMatchObject({
      tags: [{ key: "env", value: "dev" }],
      contentType: "text/plain",
    });

    await data("s3_update_object", { bucket, key, metadata: [{ key: "Owner", value: "qa" }] });
    expect(await read()).toMatchObject({
      contentType: "text/plain",
      metadata: { owner: "qa" },
      tags: [{ key: "env", value: "dev" }],
    });

    await data("s3_update_object", { bucket, key, contentType: "application/json" });
    expect(await read()).toMatchObject({
      contentType: "application/json",
      metadata: { owner: "qa" },
    });
    expect(await data("s3_get_object", { bucket, key })).toMatchObject({ text: body });

    await data("s3_update_object", { bucket, key, metadata: [] });
    const cleared = await read();
    expect(cleared.metadata).toBeUndefined();
    expect(cleared.contentType).toBe("application/json");

    const refused = await call("s3_update_object", { bucket, key });
    expect(refused.isError).toBe(true);
    expect(refused.content[0].text).toContain("Set at least one of tags, contentType or metadata.");
  });
});

describe("S3 transfer", () => {
  const bucket = uniqueName("mcp-xfer");
  const otherBucket = uniqueName("mcp-xfer");
  const body = "transfer me";
  const put = (target: string, key: string) =>
    data("s3_put_object", {
      bucket: target,
      key,
      contentBase64: Buffer.from(body).toString("base64"),
    });
  const keysIn = async (target: string, prefix = "") =>
    (await data("s3_read_object", { method: "list", bucket: target, prefix })).items
      .map((row: { key: string }) => row.key)
      .sort();
  const transfer = (args: object) => call("s3_transfer_object", { bucket, ...args });

  beforeAll(async () => {
    await data("s3_create_bucket", { bucket });
    await data("s3_create_bucket", { bucket: otherBucket });
    await put(bucket, "src/a.txt");
    await put(bucket, "src/dir/b.txt");
  });

  afterAll(async () => {
    await call("s3_delete_bucket", { bucket, emptyFirst: true });
    await call("s3_delete_bucket", { bucket: otherBucket, emptyFirst: true });
  });

  it("copies to another prefix and keeps the source", async () => {
    const result = await transfer({
      prefix: "src/",
      keys: ["src/a.txt", "src/dir/"],
      destinationBucket: bucket,
      destinationFolder: "copy",
    });
    expect(result.isError, result.content[0].text).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ count: 2 });
    expect(await keysIn(bucket, "copy/")).toEqual(["copy/a.txt", "copy/dir/"]);
    expect(await keysIn(bucket, "copy/dir/")).toEqual(["copy/dir/b.txt"]);
    expect(await keysIn(bucket, "src/")).toEqual(["src/a.txt", "src/dir/"]);
  });

  it("copies to another bucket", async () => {
    const result = await transfer({
      prefix: "src/",
      keys: ["src/a.txt"],
      destinationBucket: otherBucket,
    });
    expect(result.isError, result.content[0].text).toBeFalsy();
    expect(await keysIn(otherBucket)).toEqual(["a.txt"]);
    expect((await data("s3_get_object", { bucket: otherBucket, key: "a.txt" })).text).toBe(body);
  });

  it("moves: the source is gone and the target is there", async () => {
    const result = await transfer({
      prefix: "src/",
      keys: ["src/dir/"],
      destinationBucket: otherBucket,
      destinationFolder: "moved",
      move: true,
    });
    expect(result.isError, result.content[0].text).toBeFalsy();
    expect(await keysIn(otherBucket, "moved/dir/")).toEqual(["moved/dir/b.txt"]);
    expect(await keysIn(bucket, "src/dir/")).toEqual([]);
  });

  it("refuses the same place with the console message", async () => {
    const result = await transfer({
      prefix: "src/",
      keys: ["src/a.txt"],
      destinationBucket: bucket,
      destinationFolder: "src",
    });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Pick a different destination.");
  });

  it("renames with newName", async () => {
    const result = await transfer({ prefix: "src/", keys: ["src/a.txt"], newName: "renamed.txt" });
    expect(result.isError, result.content[0].text).toBeFalsy();
    const keys = await keysIn(bucket, "src/");
    expect(keys).toContain("src/renamed.txt");
    expect(keys).not.toContain("src/a.txt");
  });

  it("takes a prefix without the trailing slash as a folder", async () => {
    await put(bucket, "pre/f.txt");
    const result = await transfer({
      prefix: "pre",
      keys: ["pre/f.txt"],
      destinationBucket: bucket,
      destinationFolder: "slashless",
    });
    expect(result.isError, result.content[0].text).toBeFalsy();
    expect(await keysIn(bucket, "slashless/")).toEqual(["slashless/f.txt"]);
  });

  it("move with a missing key returns isError and keeps the source", async () => {
    await put(bucket, "keep/stay.txt");
    const result = await transfer({
      prefix: "keep/",
      keys: ["keep/missing.txt"],
      destinationBucket: otherBucket,
      move: true,
    });
    expect(result.isError).toBe(true);
    expect(await keysIn(bucket, "keep/")).toEqual(["keep/stay.txt"]);
  });
});

describe("S3 lifecycle rules", () => {
  const bucket = uniqueName("mcp-lcr");
  const rule = { bucket, id: "expire-tmp", prefix: "tmp/", expireDays: "1" };
  const readRules = async () =>
    (await data("s3_read_bucket", { method: "lifecycle", bucket })).rules;

  afterAll(async () => {
    await call("s3_delete_bucket", { bucket, emptyFirst: true });
  });

  it("creates a rule, refuses its name again, then deletes it", async () => {
    await data("s3_create_bucket", { bucket });

    expect(await data("s3_create_lifecycle_rule", rule)).toMatchObject({ id: rule.id });
    expect(await readRules()).toEqual([
      {
        id: rule.id,
        status: "Enabled",
        prefix: rule.prefix,
        actions: ["Expire current versions after 1 day"],
      },
    ]);

    const duplicate = await call("s3_create_lifecycle_rule", { ...rule, abortDays: "7" });
    expect(duplicate.isError).toBe(true);
    expect(duplicate.content[0].text).toContain("A rule with this name already exists.");
    expect(await readRules()).toHaveLength(1);

    expect(await data("s3_delete_lifecycle_rule", { bucket, id: rule.id })).toMatchObject({
      deleted: rule.id,
    });
    expect(await readRules()).toEqual([]);
  });
});

describe("S3 restore version", () => {
  const bucket = uniqueName("mcp-rst");
  const key = "versions/a.txt";
  const put = (text: string) =>
    data("s3_put_object", { bucket, key, contentBase64: Buffer.from(text).toString("base64") });

  afterAll(async () => {
    await call("s3_delete_bucket", { bucket, emptyFirst: true });
  });

  it("restores the first version so get returns its body", async () => {
    await data("s3_create_bucket", { bucket });
    await data("s3_update_bucket", { bucket, versioning: { status: "Enabled" } });
    await put("v1");
    await put("v2");
    const history = await data("s3_read_object", { method: "history", bucket, key });
    expect(history.items).toHaveLength(2);
    const first = history.items.find((row: { isLatest: boolean }) => !row.isLatest);

    await data("s3_restore_version", { bucket, key, versionId: first.versionId });
    expect(await data("s3_get_object", { bucket, key })).toMatchObject({ text: "v1" });

    const after = await data("s3_read_object", { method: "history", bucket, key });
    expect(after.items).toHaveLength(3);

    const missing = await call("s3_restore_version", { bucket, key, versionId: "nope" });
    expect(missing.isError).toBe(true);
    expect(JSON.stringify(missing)).toContain("NoSuchVersion");
  });
});

describe("S3 EventBridge toggle", () => {
  const bucket = uniqueName("mcp-eb");
  const queue = uniqueName("mcp-eb");
  const readNotifications = () => data("s3_read_bucket", { method: "notifications", bucket });

  afterAll(async () => {
    await call("s3_delete_bucket", { bucket, emptyFirst: true });
    await call("sqs_delete_queue", { queues: [queue] });
  });

  it("turns EventBridge on and off and keeps the existing rule", async () => {
    await data("s3_create_bucket", { bucket });
    await data("sqs_create_queue", { queue });
    const { arn } = await data("sqs_read_queue", { method: "get", queue });
    await data("s3_create_notification", {
      bucket,
      destination: "sqs",
      target: arn,
      id: "keep",
      prefix: FILTER_PREFIX,
      suffix: FILTER_SUFFIX,
    });
    const before = await readNotifications();

    await data("s3_update_bucket", { bucket, eventBridge: true });
    expect(await readNotifications()).toEqual({ ...before, eventBridge: true });

    await data("s3_update_bucket", { bucket, eventBridge: false });
    expect(await readNotifications()).toEqual({ ...before, eventBridge: false });
  });
});

describe("S3 CORS", () => {
  const bucket = uniqueName("mcp-cors");
  const origin = "http://localhost:3000";
  const cors = [{ AllowedMethods: ["GET"], AllowedOrigins: [origin], AllowedHeaders: ["*"] }];
  const readCors = async () => (await data("s3_read_bucket", { method: "cors", bucket })).cors;

  afterAll(async () => {
    await call("s3_delete_bucket", { bucket, emptyFirst: true });
  });

  it("sets, reads back, gets a preflight answer from Floci and clears", async () => {
    await data("s3_create_bucket", { bucket });
    const updated = await data("s3_update_bucket", { bucket, cors });
    expect(updated.consoleUrl).toBe(`${CONSOLE_URL}/s3/buckets/${bucket}?tab=permissions`);
    expect(await readCors()).toMatchObject(cors);

    const preflight = await fetch(`${(await consoleConfig()).flociPublicUrl}/${bucket}/a.txt`, {
      method: "OPTIONS",
      headers: { Origin: origin, "Access-Control-Request-Method": "GET" },
    });
    expect(preflight.headers.get("access-control-allow-origin")).toBe(origin);

    await data("s3_update_bucket", { bucket, cors: null });
    expect(await readCors()).toBeNull();
  });
});

describe("S3 bucket tags and policy", () => {
  const bucket = uniqueName("mcp-tags");
  const policyFor = (principal: object | string) => ({
    Version: "2012-10-17",
    Statement: [
      {
        Effect: "Allow",
        Principal: principal,
        Action: "s3:GetObject",
        Resource: `arn:aws:s3:::${bucket}/*`,
      },
    ],
  });
  const policy = policyFor({ AWS: `arn:aws:iam::${ACCOUNT_ID}:root` });

  afterAll(async () => {
    await call("s3_delete_bucket", { bucket, emptyFirst: true });
  });

  it("sets and removes tags", async () => {
    await data("s3_create_bucket", { bucket });
    const tags = [{ key: "env", value: "dev" }];
    expect(await data("s3_update_bucket", { bucket, tags })).toMatchObject({ tags });
    expect(await data("s3_read_bucket", { method: "get", bucket })).toMatchObject({ tags });
    await data("s3_update_bucket", { bucket, tags: [] });
    expect(await data("s3_read_bucket", { method: "get", bucket })).toMatchObject({ tags: [] });
  });

  it("sets and deletes the policy", async () => {
    const updated = await data("s3_update_bucket", { bucket, policy });
    expect(updated.policy).toEqual(policy);
    expect(updated.consoleUrl).toBe(`${CONSOLE_URL}/s3/buckets/${bucket}?tab=permissions`);
    const saved = await data("s3_read_bucket", { method: "policy", bucket });
    expect(saved.policy).toEqual(policy);
    expect(await data("s3_update_bucket", { bucket, policy: null })).toMatchObject({
      policy: null,
    });
    expect(
      JSON.stringify(await data("s3_read_bucket", { method: "policy", bucket })),
    ).not.toContain("s3:GetObject");
  });

  it("refuses a public policy while Block Public Access is on", async () => {
    const result = await call("s3_update_bucket", { bucket, policy: policyFor("*") });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("DeletePublicAccessBlock");
  });

  it("saves the policy first, so a refused policy leaves the tags unsaved", async () => {
    const result = await call("s3_update_bucket", {
      bucket,
      tags: [{ key: "a", value: "1" }],
      policy: policyFor("*"),
    });
    expect(result.isError).toBe(true);
    expect(await data("s3_read_bucket", { method: "get", bucket })).toMatchObject({ tags: [] });
  });
});

describe("S3 pre-signed URLs", () => {
  const bucket = uniqueName("mcp-sign");

  afterAll(async () => {
    await call("s3_delete_bucket", { bucket, emptyFirst: true });
  });

  it("downloads with a GET URL", async () => {
    await data("s3_create_bucket", { bucket });
    await data("s3_put_object", { bucket, key: "a.txt", contentBase64: "YQ==" });
    const signed = await data("s3_presign_object", { bucket, key: "a.txt" });
    expect(signed).toMatchObject({ method: "GET", expiresIn: 3600 });
    expect(await (await fetch(signed.url)).text()).toBe("a");
  });

  it("uploads with a PUT URL", async () => {
    const { url } = await data("s3_presign_object", {
      bucket,
      key: "b.txt",
      method: "PUT",
      expiresIn: "60",
    });
    expect((await fetch(url, { method: "PUT", body: "new" })).ok).toBe(true);
    expect(await data("s3_get_object", { bucket, key: "b.txt" })).toMatchObject({ text: "new" });
  });

  it("refuses a GET URL for a missing object", async () => {
    const result = await call("s3_presign_object", { bucket, key: "missing.txt" });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(`Object missing.txt doesn't exist in bucket ${bucket}.`);
  });
});

describe("S3 empty bucket and multipart uploads", () => {
  const bucket = uniqueName("mcp-empty");
  const key = "k.txt";
  const s3 = () => new S3Client({ ...viaConsole(region), forcePathStyle: true });

  afterAll(async () => {
    await call("s3_delete_bucket", { bucket, emptyFirst: true });
  });

  it("deletes every version and delete marker and keeps the bucket", async () => {
    await data("s3_create_bucket", { bucket });
    await data("s3_update_bucket", { bucket, versioning: { status: "Enabled" } });
    await data("s3_put_object", { bucket, key, contentBase64: "djE=" });
    await data("s3_put_object", { bucket, key, contentBase64: "djI=" });
    await data("s3_delete_object", { bucket, objects: [{ key }] });

    expect(await data("s3_empty_bucket", { bucket })).toMatchObject({ deleted: 3 });
    const listing = await data("s3_read_object", { method: "list", bucket, showVersions: true });
    expect(listing.items).toEqual([]);
    expect(await data("s3_read_bucket", { method: "get", bucket })).toMatchObject({ name: bucket });
  });

  it("tells to send emptyFirst when a bucket with objects is deleted", async () => {
    await data("s3_put_object", { bucket, key, contentBase64: "djE=" });

    const refused = await call("s3_delete_bucket", { bucket });
    expect(refused.isError).toBe(true);
    expect(refused.content[0].text).toContain("Send emptyFirst: true");
  });

  it("aborts an incomplete multipart upload", async () => {
    const { UploadId } = await s3().send(
      new CreateMultipartUploadCommand({ Bucket: bucket, Key: "big.zip" }),
    );
    const before = await data("s3_read_bucket", { method: "multipart", bucket });
    expect(before.items.map((upload: { UploadId: string }) => upload.UploadId)).toContain(UploadId);

    const aborted = await data("s3_abort_multipart_upload", {
      bucket,
      uploads: [{ key: "big.zip", uploadId: UploadId }],
    });
    expect(aborted).toMatchObject({ count: 1 });
    expect((await data("s3_read_bucket", { method: "multipart", bucket })).items).toEqual([]);
  });
});

describe("Lambda", () => {
  const name = uniqueName("mcp-fn");
  const orphan = uniqueName("mcp-orphan");
  const queue = uniqueName("mcp-fnq");
  const bucket = uniqueName("mcp-fnb");
  const table = uniqueName("mcp-fnt");
  const marker = uniqueName("event");
  const lambda = () => new LambdaClient(viaConsole(region));
  const logs = () => new CloudWatchLogsClient(viaConsole(region));
  const v2Code = `export const handler = async (event) => {
  console.log("Got", JSON.stringify(event));
  return { statusCode: 200, body: JSON.stringify(event.echo ?? "v2") };
};
`;
  const read = (method: string, extra: object = {}) =>
    data("lambda_read_function", { method, function: name, ...extra });
  const triggers = async () =>
    (await read("triggers")).triggers as {
      id: string;
      source: string;
      enabled?: boolean;
      batchSize?: number;
      consoleUrl: string;
    }[];

  afterAll(async () => {
    await call("sqs_delete_queue", { queues: [queue] });
    await call("s3_delete_bucket", { bucket, emptyFirst: true });
    await new DynamoDBClient(viaConsole(region))
      .send(new DeleteTableCommand({ TableName: table }))
      .catch(() => {});
    for (const fn of [name, orphan]) {
      await lambda()
        .send(new DeleteFunctionCommand({ FunctionName: fn }))
        .catch(() => {});
      await logs()
        .send(new DeleteLogGroupCommand({ logGroupName: `/aws/lambda/${fn}` }))
        .catch(() => {});
    }
  });

  it("creates a function once and reads it", async () => {
    const created = await data("lambda_create_function", {
      function: name,
      environment: { STAGE: "it" },
    });
    expect(created.consoleUrl).toBe(`${CONSOLE_URL}/lambda/functions/${name}`);
    const again = await call("lambda_create_function", { function: name });
    expect(again.isError).toBe(true);
    expect(again.content[0].text).toContain(`A function named ${name} already exists.`);

    await waitFor("function active", async () =>
      (await read("get")).configuration.state === "Active" ? true : undefined,
    );
    const list = await data("lambda_read_function", { method: "list" });
    expect(list.items.map((fn: { function: string }) => fn.function)).toContain(name);
    const got = await read("get");
    expect(got.configuration.environment).toEqual({ STAGE: "it" });
    expect(got.consoleUrl).toBe(`${CONSOLE_URL}/lambda/functions/${name}?tab=configuration`);
    const viaArn = await data("lambda_read_function", {
      method: "get",
      function: got.configuration.arn,
    });
    expect(viaArn.consoleUrl).toBe(got.consoleUrl);
    expect(got).toHaveProperty("asyncInvocation");
    expect(await triggers()).toEqual([]);
  });

  it("reads the code and its files", async () => {
    const { files } = await read("code");
    expect(files).toContainEqual(expect.objectContaining({ path: "index.mjs", text: true }));
    const file = await read("code", { path: "index.mjs" });
    expect(file.text).toContain("export const handler");
  });

  it("invokes with a template and finds the log line", async () => {
    const result = await data("lambda_invoke_function", {
      function: name,
      template: "Hello world",
    });
    expect(result).toMatchObject({ status: "succeeded" });
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
    expect(JSON.stringify(result.response)).toContain("Hello from Lambda!");
    expect(result.consoleUrl).toBe(`${CONSOLE_URL}/lambda/functions/${name}?tab=test`);

    const line = await waitFor("log line", async () => {
      const { items } = await read("logs", { filterPattern: "value1" });
      return items.length ? items : undefined;
    });
    expect(line[0].message).toContain("value1");
    expect(new Date(line[0].timestamp).toISOString()).toBe(line[0].timestamp);
    const errors = await read("logs", { filterPattern: "value1", errorsOnly: true });
    expect(errors.items).toEqual([]);
  });

  it("deploys new code and refuses unknown or too large files", async () => {
    const deployed = await data("lambda_deploy_code", {
      function: name,
      files: { "index.mjs": v2Code },
    });
    expect(deployed.deployed).toEqual(["index.mjs"]);
    await waitFor("new code", async () => {
      const { response } = await data("lambda_invoke_function", { function: name, payload: "{}" });
      return JSON.stringify(response).includes("v2") ? true : undefined;
    });

    const missing = await call("lambda_deploy_code", {
      function: name,
      files: { "nope.mjs": "x" },
    });
    expect(missing.isError).toBe(true);
    expect(missing.content[0].text).toContain("nope.mjs");
    const big = await call("lambda_deploy_code", {
      function: name,
      files: { "index.mjs": "x".repeat(MAX_TEXT_CHARS + 1) },
    });
    expect(big.isError).toBe(true);
    expect(big.content[0].text).toContain("too large for MCP");
    expect((await read("code", { path: "index.mjs" })).text).toBe(v2Code);
  });

  it("cuts a long response and leaves out parsedBody", async () => {
    const payload = JSON.stringify({ echo: "x".repeat(MAX_TEXT_CHARS) });
    const result = await data("lambda_invoke_function", { function: name, payload });
    expect(result).toMatchObject({ status: "succeeded", truncated: true });
    expect(result.response).toHaveLength(MAX_TEXT_CHARS);
    expect(result).not.toHaveProperty("parsedBody");
  });

  it("updates configuration, environment and async invocation", async () => {
    await data("lambda_update_function", { function: name, general: { memory: 256 } });
    const { configuration } = await read("get");
    expect(configuration).toMatchObject({ memory: 256, timeout: 3 });

    await data("lambda_update_function", { function: name, environment: { A: "1" } });
    expect((await read("get")).configuration.environment).toEqual({ A: "1" });

    await data("lambda_update_function", { function: name, asyncInvocation: { retryAttempts: 0 } });
    expect((await read("get")).asyncInvocation).toMatchObject({ MaximumRetryAttempts: 0 });
    await data("lambda_update_function", { function: name, asyncInvocation: null });
    expect((await read("get")).asyncInvocation).toBeNull();
  });

  it("invokes async and links to Monitor", async () => {
    const result = await data("lambda_invoke_function", {
      function: name,
      invocationType: "async",
    });
    expect(result.status).toBe("accepted");
    expect(result.consoleUrl).toBe(`${CONSOLE_URL}/lambda/functions/${name}?tab=monitor`);
  });

  it("adds, edits and deletes an SQS trigger", async () => {
    const { arn } = await data("sqs_create_queue", { queue });
    const added = await data("lambda_add_trigger", {
      function: name,
      source: "sqs",
      queue,
    });
    expect(added.id).toMatch(/^mapping:/);
    const twice = await call("lambda_add_trigger", {
      function: name,
      source: "sqs",
      queue: arn,
    });
    expect(twice.content[0].text).toContain("Already has a trigger for this source");
    const [first] = await triggers();
    expect(first).toMatchObject({ batchSize: 10, enabled: true });
    expect(first.consoleUrl).toBe(`${CONSOLE_URL}/lambda/functions/${name}?tab=triggers`);

    await data("sqs_send_message", { queue, body: marker });
    await waitFor("SQS event in the logs", async () => {
      const { items } = await read("logs", { filterPattern: `"${marker}"` });
      return items.length ? true : undefined;
    });

    const updated = await data("lambda_update_trigger", {
      function: name,
      id: added.id,
      batchSize: 5,
      enabled: false,
    });
    const [row] = await triggers();
    expect(row).toMatchObject({ batchSize: 5, enabled: false });
    expect(updated).toMatchObject({
      id: added.id,
      batchSize: 5,
      enabled: false,
      consoleUrl: row.consoleUrl,
    });

    const wrong = await call("lambda_delete_trigger", {
      function: uniqueName("mcp-other"),
      id: added.id,
    });
    expect(wrong.content[0].text).toBe(`Trigger ${added.id} not found; read the triggers again.`);
    expect(await triggers()).toHaveLength(1);

    await data("lambda_delete_trigger", { function: name, id: added.id.replace(/^mapping:/, "") });
    expect(await triggers()).toEqual([]);
  });

  it("adds an S3 trigger next to another notification on the same bucket", async () => {
    const { arn: queueArn } = await data("sqs_read_queue", { method: "get", queue });
    await data("s3_create_bucket", { bucket });
    const [trigger, notification] = await Promise.all([
      call("lambda_add_trigger", { function: name, source: "s3", bucket, prefix: "a/" }),
      call("s3_create_notification", {
        bucket,
        id: "to-queue",
        events: ["s3:ObjectCreated:*"],
        prefix: "b/",
        destination: "sqs",
        target: queueArn,
      }),
    ]);
    expect(trigger.isError, trigger.content[0].text).toBeFalsy();
    expect(notification.isError, notification.content[0].text).toBeFalsy();
    expect((await data("s3_read_bucket", { method: "notifications", bucket })).rules).toHaveLength(
      2,
    );

    const stale = await call("lambda_delete_trigger", { function: name, id: `s3:${bucket}:9` });
    expect(stale.content[0].text).toBe(
      `Trigger s3:${bucket}:9 not found; read the triggers again.`,
    );

    const s3Row = (await triggers()).find((row) => row.source === "s3")!;
    await data("lambda_delete_trigger", { function: name, id: s3Row.id });
    const { rules } = await data("s3_read_bucket", { method: "notifications", bucket });
    expect(rules).toEqual([expect.objectContaining({ id: "to-queue" })]);
  });

  it("deletes an API Gateway permission whose API is gone", async () => {
    await new LambdaClient(viaConsole(region)).send(
      new AddPermissionCommand({
        FunctionName: name,
        StatementId: "gone",
        Action: "lambda:InvokeFunction",
        Principal: "apigateway.amazonaws.com",
        SourceArn: `arn:aws:execute-api:${region}:${ACCOUNT_ID}:gone/*/GET/orders`,
      }),
    );
    const row = (await triggers()).find((item) => item.source === "apigateway")!;
    await data("lambda_delete_trigger", { function: name, id: row.id });
    expect((await triggers()).filter((item) => item.source === "apigateway")).toEqual([]);
  });

  it("refuses a DynamoDB table whose stream is off", async () => {
    await new DynamoDBClient(viaConsole(region)).send(
      new CreateTableCommand({
        TableName: table,
        AttributeDefinitions: [{ AttributeName: "id", AttributeType: "S" }],
        KeySchema: [{ AttributeName: "id", KeyType: "HASH" }],
        BillingMode: "PAY_PER_REQUEST",
      }),
    );
    const result = await call("lambda_add_trigger", {
      function: name,
      source: "dynamodb",
      table,
    });
    expect(result.content[0].text).toContain(`${table}: Stream is off.`);
  });

  it("deletes the trigger a deleted function kept", async () => {
    await data("lambda_create_function", { function: orphan });
    const { arn } = await data("sqs_read_queue", { method: "get", queue });
    const { id } = await data("lambda_add_trigger", {
      function: orphan,
      source: "sqs",
      queue: arn,
    });
    await data("lambda_delete_function", { functions: [orphan], deleteTriggers: false });

    await data("lambda_delete_trigger", { function: orphan, id });
    expect((await data("sqs_read_queue", { method: "triggers", queue })).triggers).toEqual([]);
  });

  it("deletes the function with its log group", async () => {
    expect(await data("lambda_delete_function", { functions: [name] })).toMatchObject({ count: 1 });
    const { logGroups = [] } = await logs().send(
      new DescribeLogGroupsCommand({ logGroupNamePrefix: `/aws/lambda/${name}` }),
    );
    expect(logGroups.filter((group) => group.logGroupName === `/aws/lambda/${name}`)).toEqual([]);
  });
});

describe("SNS topics and SMS", () => {
  const topic = uniqueName("mcp");
  const fifoTopic = `${uniqueName("mcp")}.fifo`;
  const sns = (name: string, args: object = {}) => data(name, args, ALL_SERVICES);

  afterAll(async () => {
    for (const name of [topic, fifoTopic])
      await call("sns_delete_topic", { topic: name }, ALL_SERVICES);
  });

  it("creates a topic once and lists it", async () => {
    const created = await sns("sns_create_topic", { topic });
    expect(created).toMatchObject({ name: topic, fifo: false });
    expect(created).not.toHaveProperty("existed");
    expect(created.consoleUrl).toBe(`${CONSOLE_URL}/sns/topics/${topic}`);

    expect(await sns("sns_create_topic", { topic })).toMatchObject({ name: topic, existed: true });

    const { items } = await sns("sns_read_topic", { method: "list" });
    expect(items.map((item: { name: string }) => item.name)).toContain(topic);
  });

  it("asks for a message group ID on a FIFO topic", async () => {
    await sns("sns_create_topic", { topic: fifoTopic, type: "fifo" });
    const result = await call(
      "sns_publish_message",
      { topic: fifoTopic, message: "hi" },
      ALL_SERVICES,
    );
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Enter a message group ID.");
  });

  it("publishes with attributes given as an object", async () => {
    const { messageId } = await sns("sns_publish_message", {
      topic,
      message: "hi",
      attributes: { type: "paid", amount: 5 },
    });
    expect(messageId).toEqual(expect.any(String));
  });

  it("sends a text message and reads it back", async () => {
    const message = uniqueName("sms");
    await sns("sns_publish_sms", { phoneNumber: SMS_NUMBER, message });
    const { items } = await sns("sns_read_sms", { search: message });
    expect(items).toEqual([
      expect.objectContaining({ phoneNumber: SMS_NUMBER, message, sentAt: expect.any(String) }),
    ]);
  });

  it("deletes a topic and reports a missing one", async () => {
    await sns("sns_delete_topic", { topic });
    const missing = await call("sns_delete_topic", { topic }, ALL_SERVICES);
    expect(missing.isError).toBe(true);
    expect(missing.content[0].text).toBe(`Topic ${topic} not found.`);
  });
});

describe("SNS fan-out", () => {
  const topic = uniqueName("mcp-fan");
  const fifoTopic = `${uniqueName("mcp-fan")}.fifo`;
  const audit = uniqueName("mcp-audit");
  const auditAll = uniqueName("mcp-all");
  const bucket = uniqueName("mcp-fan");
  const sns = (name: string, args: object = {}) => data(name, args, ALL_SERVICES);
  let auditSubscription: string;
  let auditAllSubscription: string;

  const bodies = async (queue: string): Promise<string> =>
    (await data("sqs_peek_message", { queue })).items
      .map((message: { body: string }) => message.body)
      .join("\n");

  afterAll(async () => {
    await call("s3_delete_bucket", { bucket, emptyFirst: true });
    for (const name of [topic, fifoTopic])
      await call("sns_delete_topic", { topic: name }, ALL_SERVICES);
    await call("sqs_delete_queue", { queues: [audit, auditAll] });
  });

  it("delivers only the messages the filter policy matches", async () => {
    await sns("sns_create_topic", { topic });
    await data("sqs_create_queue", { queue: audit });
    const created = await sns("sns_create_subscription", {
      topic,
      queue: audit,
      filterPolicy: ORDER_POLICY,
    });
    auditSubscription = created.subscriptionArn;
    expect(created.warning).toBeUndefined();

    for (const type of ["order", "other"])
      await sns("sns_publish_message", {
        topic,
        message: `${type}-body`,
        attributes: [{ name: "type", type: "String", value: type }],
      });

    await expect
      .poll(async () => (await bodies(audit)).includes("order-body"), { timeout: POLL_TIMEOUT_MS })
      .toBe(true);
    expect(await bodies(audit)).not.toContain("other-body");
  });

  it("changes raw delivery and keeps the filter policy", async () => {
    const updated = await sns("sns_update_subscription", {
      subscriptionArn: auditSubscription,
      rawDelivery: true,
    });
    expect(updated.rawDelivery).toBe(true);

    const { items } = await sns("sns_read_topic", { method: "subscriptions", topic });
    const subscription = items.find(
      (item: { subscriptionArn: string }) => item.subscriptionArn === auditSubscription,
    );
    expect(subscription.rawDelivery).toBe(true);
    expect(JSON.parse(subscription.filterPolicy)).toEqual(JSON.parse(ORDER_POLICY));
  });

  it("refuses the targets AWS refuses and warns about localhost", async () => {
    await sns("sns_create_topic", { topic: fifoTopic, type: "fifo" });
    const toUrl = await call(
      "sns_create_subscription",
      { topic: fifoTopic, protocol: "http", url: "http://example.com/sns" },
      ALL_SERVICES,
    );
    expect(toUrl.content[0].text).toBe(FIFO_TOPIC_SQS_ONLY);

    const fifoQueue = `${uniqueName("mcp")}.fifo`;
    await data("sqs_create_queue", { queue: fifoQueue, type: "fifo" });
    const toFifoQueue = await call(
      "sns_create_subscription",
      { topic, queue: fifoQueue },
      ALL_SERVICES,
    );
    await data("sqs_delete_queue", { queues: [fifoQueue] });
    expect(toFifoQueue.content[0].text).toBe(FIFO_QUEUE_NEEDS_FIFO_TOPIC);

    const local = await sns("sns_create_subscription", {
      topic,
      protocol: "http",
      url: "http://localhost:3000/sns",
    });
    expect(local.warning).toBe(LOCAL_URL_WARNING);
    await sns("sns_delete_subscription", { subscriptionArn: local.subscriptionArn });
  });

  it("sends S3 events through the topic to the queue without a filter", async () => {
    await data("sqs_create_queue", { queue: auditAll });
    auditAllSubscription = (await sns("sns_create_subscription", { topic, queue: auditAll }))
      .subscriptionArn;

    const scopeOnly = await call(
      "sns_update_subscription",
      { subscriptionArn: auditAllSubscription, filterScope: "MessageBody" },
      ALL_SERVICES,
    );
    expect(scopeOnly.content[0].text).toBe(FILTER_SCOPE_NEEDS_POLICY);

    await data("s3_create_bucket", { bucket });
    await data("s3_create_notification", { bucket, destination: "sns", target: topic });
    await data("s3_put_object", {
      bucket,
      key: MATCHING_KEY,
      contentBase64: Buffer.from("{}").toString("base64"),
    });

    await expect
      .poll(async () => (await bodies(auditAll)).includes(MATCHING_KEY), {
        timeout: POLL_TIMEOUT_MS,
      })
      .toBe(true);
    expect(await bodies(audit)).not.toContain(MATCHING_KEY);
  });

  it("deletes subscriptions", async () => {
    for (const subscriptionArn of [auditSubscription, auditAllSubscription])
      await sns("sns_delete_subscription", { subscriptionArn });
    const { items } = await sns("sns_read_topic", { method: "subscriptions", topic });
    expect(items).toEqual([]);
  });
});

describe("DynamoDB read tools", () => {
  const table = uniqueName("mcp-ddb");
  const binaryTable = uniqueName("mcp-ddb-bin");
  const textSortTable = uniqueName("mcp-ddb-str");
  const index = "byStatus";
  const itemCount = 3;
  const minPendingDays = 7;
  const dynamodb = () => new DynamoDBClient(viaConsole(region));
  const kms = () => new KMSClient(viaConsole(region));
  let keyArn = "";
  const readTable = (method: string) => data("dynamodb_read_table", { method, table });
  const readItem = (args: object) => data("dynamodb_read_item", { table, ...args });

  beforeAll(async () => {
    const { KeyMetadata } = await kms().send(new CreateKeyCommand({ Description: table }));
    keyArn = KeyMetadata!.Arn!;
    await dynamodb().send(
      new CreateTableCommand({
        TableName: table,
        BillingMode: "PAY_PER_REQUEST",
        AttributeDefinitions: [
          { AttributeName: "userId", AttributeType: "S" },
          { AttributeName: "createdAt", AttributeType: "N" },
          { AttributeName: "status", AttributeType: "S" },
        ],
        KeySchema: [
          { AttributeName: "userId", KeyType: "HASH" },
          { AttributeName: "createdAt", KeyType: "RANGE" },
        ],
        GlobalSecondaryIndexes: [
          {
            IndexName: index,
            KeySchema: [{ AttributeName: "status", KeyType: "HASH" }],
            Projection: { ProjectionType: "ALL" },
          },
        ],
        StreamSpecification: { StreamEnabled: true, StreamViewType: "NEW_IMAGE" },
        SSESpecification: { Enabled: true, SSEType: "KMS", KMSMasterKeyId: keyArn },
      }),
    );
    const items: Record<string, AttributeValue>[] = [
      { userId: { S: "u1" }, createdAt: { N: "1" }, status: { S: "active" } },
      { userId: { S: "u1" }, createdAt: { N: "3" }, status: { S: "done" } },
      { userId: { S: "u2" }, createdAt: { N: "2" } },
    ];
    for (const Item of items) await dynamodb().send(new PutItemCommand({ TableName: table, Item }));

    await dynamodb().send(
      new CreateTableCommand({
        TableName: binaryTable,
        BillingMode: "PAY_PER_REQUEST",
        AttributeDefinitions: [{ AttributeName: "id", AttributeType: "B" }],
        KeySchema: [{ AttributeName: "id", KeyType: "HASH" }],
      }),
    );
    await dynamodb().send(
      new PutItemCommand({
        TableName: binaryTable,
        Item: { id: { B: new Uint8Array([1, 2, 3]) }, name: { S: "blob" } },
      }),
    );

    await dynamodb().send(
      new CreateTableCommand({
        TableName: textSortTable,
        BillingMode: "PAY_PER_REQUEST",
        AttributeDefinitions: [
          { AttributeName: "userId", AttributeType: "S" },
          { AttributeName: "orderId", AttributeType: "S" },
        ],
        KeySchema: [
          { AttributeName: "userId", KeyType: "HASH" },
          { AttributeName: "orderId", KeyType: "RANGE" },
        ],
      }),
    );
    for (const orderId of ["2025-12#a", "2026-01#b", "2026-02#c"])
      await dynamodb().send(
        new PutItemCommand({
          TableName: textSortTable,
          Item: { userId: { S: "u1" }, orderId: { S: orderId } },
        }),
      );
  });

  afterAll(async () => {
    for (const name of [table, binaryTable, textSortTable])
      await dynamodb()
        .send(new DeleteTableCommand({ TableName: name }))
        .catch(() => {});
    await kms()
      .send(new ScheduleKeyDeletionCommand({ KeyId: keyArn, PendingWindowInDays: minPendingDays }))
      .catch(() => {});
  });

  it("read_table list has the table", async () => {
    const { items } = await data("dynamodb_read_table", { method: "list" });
    expect(items.map((item: { TableName: string }) => item.TableName)).toContain(table);
  });

  it("read_table get has the index, TTL, stream and customer KMS key", async () => {
    const got = await readTable("get");
    expect(got).toMatchObject({
      table: {
        GlobalSecondaryIndexes: [expect.objectContaining({ IndexName: index })],
        StreamSpecification: { StreamEnabled: true, StreamViewType: "NEW_IMAGE" },
        SSEDescription: expect.objectContaining({ SSEType: "KMS", KMSMasterKeyArn: keyArn }),
      },
      timeToLive: { TimeToLiveStatus: "DISABLED" },
    });
  });

  it("read_table triggers is empty for a table without triggers", async () => {
    expect((await readTable("triggers")).triggers).toEqual([]);
  });

  it("read_item query takes a number sort key value", async () => {
    const { items } = await readItem({
      method: "query",
      format: "json",
      partitionKeyValue: "u1",
      sortKey: { operator: ">", value: 2 },
    });
    expect(items).toEqual([{ userId: "u1", createdAt: 3, status: "done" }]);
  });

  it("read_item query with begins_with on a String sort key returns the matching item", async () => {
    const { items } = await data("dynamodb_read_item", {
      table: textSortTable,
      method: "query",
      format: "json",
      partitionKeyValue: "u1",
      sortKey: { operator: "begins_with", value: "2026-01" },
    });
    expect(items).toEqual([{ userId: "u1", orderId: "2026-01#b" }]);
  });

  it("read_item scan on an index returns only items with its key", async () => {
    const { items } = await readItem({ method: "scan", format: "json", indexName: index });
    expect(items.map((item: { status: string }) => item.status).toSorted()).toEqual([
      "active",
      "done",
    ]);
  });

  it("read_item scan reads on past empty filtered pages to the end", async () => {
    const filter = {
      attribute: "status",
      operator: "=",
      type: "S",
      value: "none",
      secondValue: "",
    };
    const pages = [await readItem({ method: "scan", filters: [filter], limit: 1 })];
    while (pages.at(-1)!.nextToken && pages.length <= itemCount)
      pages.push(
        await readItem({
          method: "scan",
          filters: [filter],
          limit: 1,
          nextToken: pages.at(-1)!.nextToken,
        }),
      );

    expect(pages[0]).toMatchObject({ items: [], nextToken: expect.any(String) });
    expect(pages.at(-1)).not.toHaveProperty("nextToken");
    expect(pages.flatMap((page) => page.items)).toEqual([]);
  });

  it("read_item get finds an item by key and reports a missing one", async () => {
    const got = await readItem({
      method: "get",
      format: "json",
      key: { userId: "u2", createdAt: 2 },
    });
    expect(got.item).toEqual({ userId: "u2", createdAt: 2 });

    const missing = await call("dynamodb_read_item", {
      table,
      method: "get",
      format: "json",
      key: { userId: "u9", createdAt: 9 },
    });
    expect(missing.isError).toBe(true);
    expect(missing.content[0].text).toBe("Item not found.");
  });

  it("read_item on a binary-key table read as json returns format dynamodb with BINARY_KEY_REASON", async () => {
    const page = await data("dynamodb_read_item", {
      table: binaryTable,
      method: "scan",
      format: "json",
    });
    expect(page).toMatchObject({ format: "dynamodb", formatReason: BINARY_KEY_REASON });
    expect(page.items).toHaveLength(1);
  });
});

describe("DynamoDB item tools", () => {
  const table = uniqueName("mcp-ddb-t5");
  const putCount = 3;
  const importCount = 30;
  const pageLimit = 20;
  const dynamodb = () => new DynamoDBClient(viaConsole(region));
  const readItem = (args: object) => data("dynamodb_read_item", { table, format: "json", ...args });
  const getItem = (key: object) =>
    call("dynamodb_read_item", { table, method: "get", format: "json", key });

  async function countItems() {
    let page = await readItem({ method: "scan" });
    let count = page.items.length;
    while (page.nextToken) {
      page = await readItem({ method: "scan", nextToken: page.nextToken });
      count += page.items.length;
    }
    return count;
  }

  beforeAll(async () => {
    await dynamodb().send(
      new CreateTableCommand({
        TableName: table,
        BillingMode: "PAY_PER_REQUEST",
        AttributeDefinitions: [
          { AttributeName: "userId", AttributeType: "S" },
          { AttributeName: "createdAt", AttributeType: "N" },
        ],
        KeySchema: [
          { AttributeName: "userId", KeyType: "HASH" },
          { AttributeName: "createdAt", KeyType: "RANGE" },
        ],
      }),
    );
  });

  afterAll(async () => {
    await dynamodb()
      .send(new DeleteTableCommand({ TableName: table }))
      .catch(() => {});
  });

  it("put_item creates 3 new items with created true", async () => {
    const items = [
      { userId: "u1", createdAt: 1, note: "gift wrap" },
      { userId: "u1", createdAt: 2, status: "active" },
      { userId: "u2", createdAt: 1, status: "done" },
    ];

    const results = await Promise.all(
      items.map((item) => data("dynamodb_put_item", { table, item })),
    );

    expect(results).toEqual(items.map(() => expect.objectContaining({ created: true })));
    expect(await countItems()).toBe(putCount);
  });

  it("put_item on an existing key returns created false and replaces the whole item", async () => {
    const result = await data("dynamodb_put_item", {
      table,
      item: { userId: "u1", createdAt: 1, status: "shipped" },
    });

    expect(result).toMatchObject({ created: false });
    expect((await getItem({ userId: "u1", createdAt: 1 })).structuredContent?.item).toEqual({
      userId: "u1",
      createdAt: 1,
      status: "shipped",
    });
  });

  it("put_item without the sort key fails with the keyError message", async () => {
    const result = await call("dynamodb_put_item", { table, item: { userId: "u3" } });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe('Missing sort key "createdAt".');
  });

  it("import_item of 30 items gives 33 items, read as a page of 20 then a last page of 13", async () => {
    const items = Array.from({ length: importCount }, (_, index) => ({
      userId: "imported",
      createdAt: index + 1,
    }));

    const imported = await data("dynamodb_import_item", { table, items });
    const first = await readItem({ method: "scan", limit: pageLimit });
    const second = await readItem({ method: "scan", limit: pageLimit, nextToken: first.nextToken });

    expect(imported).toMatchObject({ count: importCount });
    expect(first.items).toHaveLength(pageLimit);
    expect(first.nextToken).toEqual(expect.any(String));
    expect(second.items).toHaveLength(putCount + importCount - pageLimit);
    expect(second).not.toHaveProperty("nextToken");
  });

  it("import_item with the same key twice in the list fails on item 2 and leaves the table unchanged", async () => {
    const result = await call("dynamodb_import_item", {
      table,
      items: [
        { userId: "x", createdAt: 1 },
        { userId: "x", createdAt: 1 },
      ],
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe("Item 2: Same key as item 1. Nothing was written.");
    expect(await countItems()).toBe(putCount + importCount);
    expect((await getItem({ userId: "x", createdAt: 1 })).content[0].text).toBe("Item not found.");
  });

  it("import_item overwrites an item whose key is already in the table", async () => {
    await data("dynamodb_import_item", {
      table,
      items: [{ userId: "u2", createdAt: 1, status: "reopened" }],
    });

    expect((await getItem({ userId: "u2", createdAt: 1 })).structuredContent?.item).toEqual({
      userId: "u2",
      createdAt: 1,
      status: "reopened",
    });
    expect(await countItems()).toBe(putCount + importCount);
  });

  it("delete_item removes only that item, then get reports Item not found.", async () => {
    const deleted = await data("dynamodb_delete_item", {
      table,
      items: [{ userId: "u1", createdAt: 2 }],
    });
    const missing = await getItem({ userId: "u1", createdAt: 2 });

    expect(deleted).toMatchObject({ count: 1 });
    expect(missing.isError).toBe(true);
    expect(missing.content[0].text).toBe("Item not found.");
    expect(await countItems()).toBe(putCount + importCount - 1);
  });
});

describe("DynamoDB table tools", () => {
  const table = uniqueName("mcp-ddb-t4");
  const offTable = uniqueName("mcp-ddb-t4-off");
  const fn = uniqueName("mcp-ddb-t4-fn");
  const index = "byStatus";
  const ttlAttribute = "expiresAt";
  const itemCount = 3;
  const dynamodb = () => new DynamoDBClient(viaConsole(region));
  const lambda = () => new LambdaClient(viaConsole(region));
  const logs = () => new CloudWatchLogsClient(viaConsole(region));
  const readTable = (method: string) => data("dynamodb_read_table", { method, table });
  const triggers = async () => (await readTable("triggers")).triggers as unknown[];

  beforeAll(async () => {
    await createTestFunction(lambda(), {
      name: fn,
      source: "export const handler = async () => ({});",
    });
  });

  afterAll(async () => {
    const { EventSourceMappings = [] } = await lambda().send(
      new ListEventSourceMappingsCommand({ FunctionName: fn }),
    );
    for (const { UUID } of EventSourceMappings)
      await lambda().send(new DeleteEventSourceMappingCommand({ UUID }));
    for (const name of [table, offTable])
      await dynamodb()
        .send(new DeleteTableCommand({ TableName: name }))
        .catch(() => {});
    await lambda()
      .send(new DeleteFunctionCommand({ FunctionName: fn }))
      .catch(() => {});
    await logs()
      .send(new DeleteLogGroupCommand({ logGroupName: `/aws/lambda/${fn}` }))
      .catch(() => {});
  });

  it("create_table makes a table with a partition key, a sort key and a GSI", async () => {
    await data("dynamodb_create_table", {
      table: table,
      partitionKey: { name: "userId", type: "S" },
      sortKey: { name: "createdAt", type: "N" },
      indexes: [
        {
          name: index,
          partitionKey: { name: "status", type: "S" },
          sortKey: { name: "createdAt", type: "N" },
        },
      ],
    });

    expect((await readTable("get")).table).toMatchObject({
      KeySchema: [
        { AttributeName: "userId", KeyType: "HASH" },
        { AttributeName: "createdAt", KeyType: "RANGE" },
      ],
      GlobalSecondaryIndexes: [expect.objectContaining({ IndexName: index })],
    });
  });

  it("update_table with stream turns the stream on", async () => {
    await data("dynamodb_update_table", {
      table,
      stream: { enabled: true, viewType: "NEW_IMAGE" },
    });

    expect((await readTable("get")).table.StreamSpecification).toEqual({
      StreamEnabled: true,
      StreamViewType: "NEW_IMAGE",
    });
  });

  it("update_table with only timeToLive turns TTL on and keeps the stream", async () => {
    await data("dynamodb_update_table", {
      table,
      timeToLive: { enabled: true, attributeName: ttlAttribute },
    });

    expect(await readTable("get")).toMatchObject({
      table: { StreamSpecification: { StreamEnabled: true } },
      timeToLive: { TimeToLiveStatus: "ENABLED", AttributeName: ttlAttribute },
    });
  });

  it("add_trigger connects a function to the stream once", async () => {
    await data("dynamodb_add_trigger", { table, function: fn });
    expect(await triggers()).toHaveLength(1);

    const again = await call("dynamodb_add_trigger", { table, function: fn });
    expect(again.isError).toBe(true);
    expect(again.content[0].text).toContain("Already has a trigger for this source");
    expect(await triggers()).toHaveLength(1);
  });

  it("add_trigger on a table whose stream is off fails with the core message", async () => {
    await data("dynamodb_create_table", {
      table: offTable,
      partitionKey: { name: "id", type: "S" },
    });

    const result = await call("dynamodb_add_trigger", { table: offTable, function: fn });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain(`${offTable}: Stream is off.`);
  });

  it("clear_table deletes every item and keeps the GSI, stream and TTL", async () => {
    for (let createdAt = 1; createdAt <= itemCount; createdAt++)
      await dynamodb().send(
        new PutItemCommand({
          TableName: table,
          Item: { userId: { S: "u1" }, createdAt: { N: String(createdAt) }, status: { S: "open" } },
        }),
      );

    expect(await data("dynamodb_clear_table", { table })).toMatchObject({ count: itemCount });
    expect((await data("dynamodb_read_item", { table, method: "scan" })).items).toEqual([]);
    expect(await readTable("get")).toMatchObject({
      table: {
        GlobalSecondaryIndexes: [expect.objectContaining({ IndexName: index })],
        StreamSpecification: { StreamEnabled: true },
      },
      timeToLive: { TimeToLiveStatus: "ENABLED", AttributeName: ttlAttribute },
    });
  });

  it("update_table turning the stream off warns that its trigger stops getting item changes", async () => {
    const result = await data("dynamodb_update_table", { table, stream: { enabled: false } });

    expect(result.warning).toBe("Item changes stop reaching 1 Lambda trigger.");
  });

  it("delete_table removes the table", async () => {
    expect(await data("dynamodb_delete_table", { table })).toMatchObject({ count: 1 });

    await expect(
      dynamodb().send(new DescribeTableCommand({ TableName: table })),
    ).rejects.toMatchObject({ name: "ResourceNotFoundException" });
  });
});

describe("DynamoDB stream to Lambda", () => {
  const table = uniqueName("mcp-ddb-t7");
  const fn = uniqueName("mcp-ddb-t7-fn");
  const logGroupName = `/aws/lambda/${fn}`;
  const invokedMarker = "LC_IT_DDB_STREAM";
  const deliveredOrder = uniqueName("order");
  const stoppedOrder = uniqueName("order");
  const deliveryTimeoutMs = 60_000;
  // "Not delivered" has no event to wait for: wait this long, then check the logs
  const stoppedStreamQuietMs = 10_000;
  const source = `
export const handler = async (event) => {
  for (const record of event.Records) console.log("${invokedMarker}", record.dynamodb.Keys.orderId.S);
};`;
  const dynamodb = () => new DynamoDBClient(viaConsole(region));
  const lambda = () => new LambdaClient(viaConsole(region));
  const logs = () => new CloudWatchLogsClient(viaConsole(region));
  const putOrder = (orderId: string) => data("dynamodb_put_item", { table, item: { orderId } });
  const loggedOrders = async () =>
    (
      (
        await logs().send(
          new FilterLogEventsCommand({ logGroupName, filterPattern: invokedMarker }),
        )
      ).events ?? []
    )
      .map((entry) => entry.message ?? "")
      .join("\n");
  const triggerStates = async () =>
    (
      (await lambda().send(new ListEventSourceMappingsCommand({ FunctionName: fn })))
        .EventSourceMappings ?? []
    ).map((mapping) => mapping.State);

  beforeAll(async () => {
    await createTestFunction(lambda(), { name: fn, source, timeout: FUNCTION_TIMEOUT_SECONDS });
    await data("dynamodb_create_table", {
      table: table,
      partitionKey: { name: "orderId", type: "S" },
    });
  });

  afterAll(async () => {
    const { EventSourceMappings = [] } = await lambda().send(
      new ListEventSourceMappingsCommand({ FunctionName: fn }),
    );
    for (const { UUID } of EventSourceMappings)
      await lambda().send(new DeleteEventSourceMappingCommand({ UUID }));
    await dynamodb()
      .send(new DeleteTableCommand({ TableName: table }))
      .catch(() => {});
    await lambda()
      .send(new DeleteFunctionCommand({ FunctionName: fn }))
      .catch(() => {});
    await logs()
      .send(new DeleteLogGroupCommand({ logGroupName }))
      .catch(() => {});
  });

  it("put_item runs the function through a trigger added with add_trigger", async () => {
    await data("dynamodb_update_table", {
      table,
      stream: { enabled: true, viewType: "NEW_IMAGE" },
    });
    await data("dynamodb_add_trigger", { table, function: fn });
    await expect.poll(triggerStates, { timeout: POLL_TIMEOUT_MS }).toEqual(["Enabled"]);

    await putOrder(deliveredOrder);

    await expect
      .poll(loggedOrders, { timeout: deliveryTimeoutMs })
      .toContain(`${invokedMarker} ${deliveredOrder}`);
  });

  it("after the stream is turned off, put_item no longer runs the function", async () => {
    await data("dynamodb_update_table", { table, stream: { enabled: false } });

    await putOrder(stoppedOrder);
    await new Promise((resolve) => setTimeout(resolve, stoppedStreamQuietMs));

    expect(await loggedOrders()).not.toContain(stoppedOrder);
  });
});

describe("SSM", () => {
  const root = `/${uniqueName("mcp-ssm")}`;
  const plain = `${root}/a`;
  const secret = `${root}/b`;
  const missing = `${root}/missing`;
  const ssm = (name: string, args: object = {}) => data(name, args, SSM_QUERY);
  const failing = (name: string, args: object = {}) => call(name, args, SSM_QUERY);

  afterAll(async () => {
    await call("ssm_delete_parameter", { parameters: [plain, secret] }, SSM_QUERY);
  });

  it("creates a String and a SecureString, and reads the secret back decrypted only on method value", async () => {
    expect(await ssm("ssm_put_parameter", { parameter: plain, value: "one" })).toMatchObject({
      parameter: plain,
      created: true,
    });
    await ssm("ssm_put_parameter", {
      parameter: secret,
      type: "SecureString",
      value: "s3cret",
      description: "the secret",
    });

    const read = await ssm("ssm_read_parameter", { method: "get", parameter: secret });
    expect(read).toMatchObject({
      type: "SecureString",
      hasValue: true,
      description: "the secret",
    });
    expect(read).not.toHaveProperty("value");
    expect(read.arn).toContain(secret);
    expect(await ssm("ssm_read_parameter", { method: "value", parameter: secret })).toMatchObject({
      value: "s3cret",
    });

    const byPath = await ssm("ssm_read_parameter", { method: "by_path", path: root });
    expect(byPath.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: plain, value: "one" }),
        expect.objectContaining({ name: secret, hasValue: true }),
      ]),
    );
    expect(JSON.stringify(byPath)).not.toContain("s3cret");
    const history = await ssm("ssm_read_parameter", { method: "history", parameter: secret });
    expect(JSON.stringify(history)).not.toContain("s3cret");
  });

  it("refuses a value over 4 KB", async () => {
    const result = await failing("ssm_put_parameter", {
      parameter: plain,
      value: "a".repeat(PARAMETER_TOO_LARGE),
    });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Use at most 4 KB: AWS refuses a bigger value.");
  });

  it("updates only the value and keeps type and description", async () => {
    const updated = await ssm("ssm_put_parameter", { parameter: secret, value: "rotated" });
    expect(updated).toMatchObject({ created: false, version: 2 });

    expect(await ssm("ssm_read_parameter", { method: "value", parameter: secret })).toMatchObject({
      value: "rotated",
    });
    expect(await ssm("ssm_read_parameter", { method: "get", parameter: secret })).toMatchObject({
      type: "SecureString",
      description: "the secret",
    });
  });

  it("keeps the allowed pattern when only the value changes", async () => {
    const patterned = `${root}/c`;
    const client = new SSMClient(viaConsole(region));
    const ALLOWED_PATTERN = "^[a-z]+$";
    await client.send(
      new PutParameterCommand({
        Name: patterned,
        Type: "String",
        Value: "abc",
        AllowedPattern: ALLOWED_PATTERN,
      }),
    );

    try {
      await ssm("ssm_put_parameter", { parameter: patterned, value: "xyz" });

      const { Parameters } = await client.send(
        new DescribeParametersCommand({
          ParameterFilters: [{ Key: "Name", Option: "Equals", Values: [patterned] }],
        }),
      );
      expect(Parameters?.[0]?.AllowedPattern).toBe(ALLOWED_PATTERN);
    } finally {
      await call("ssm_delete_parameter", { parameters: [patterned] }, SSM_QUERY);
    }
  });

  it("lists without values, reads history newest first and reads by path", async () => {
    const { items } = await ssm("ssm_read_parameter", { method: "list", search: root });
    expect(items.map((item: { name: string }) => item.name).sort()).toEqual([plain, secret]);
    expect(items.every((item: object) => !("value" in item))).toBe(true);

    const history = await ssm("ssm_read_parameter", { method: "history", parameter: secret });
    expect(history.items.map((item: { version: number }) => item.version)).toEqual([2, 1]);
    expect(JSON.stringify(history)).not.toContain("rotated");
    expect(history.consoleUrl).toContain("tab=history");

    const byPath = await ssm("ssm_read_parameter", { method: "by_path", path: root });
    expect(byPath.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: plain, value: "one" }),
        expect.objectContaining({ name: secret, hasValue: true }),
      ]),
    );

    const noSlash = await failing("ssm_read_parameter", {
      method: "by_path",
      path: root.slice(1),
    });
    expect(noSlash.isError).toBe(true);
    expect(noSlash.content[0].text).toContain("A path starts with /.");
  });

  it("deletes parameters and reports a missing one", async () => {
    const result = await failing("ssm_delete_parameter", { parameters: [plain, secret, missing] });
    expect(result.isError).toBe(true);
    expect(result.structuredContent?.failures).toEqual([`${missing}: not found`]);

    const gone = await failing("ssm_read_parameter", { method: "get", parameter: plain });
    expect(gone.isError).toBe(true);
  });
});

describe("Logs", () => {
  const group = `/${uniqueName("mcp-logs")}`;
  const stream = "main";
  const cloudWatch = () => new CloudWatchLogsClient(viaConsole(region));
  const logs = (name: string, args: object = {}) => data(name, args, LOGS_QUERY);
  const failing = (name: string, args: object = {}) => call(name, args, LOGS_QUERY);
  const readStream = (nextToken?: string) =>
    logs("logs_read_event", { group, stream, ...(nextToken && { nextToken }) });

  beforeAll(async () => {
    const now = Date.now();
    await cloudWatch().send(new CreateLogGroupCommand({ logGroupName: group }));
    await cloudWatch().send(
      new CreateLogStreamCommand({ logGroupName: group, logStreamName: stream }),
    );
    await cloudWatch().send(
      new PutLogEventsCommand({
        logGroupName: group,
        logStreamName: stream,
        logEvents: Array.from({ length: STREAM_EVENTS }, (_, index) => ({
          timestamp: now + index,
          message: `event ${index}`,
        })),
      }),
    );
  });

  afterAll(async () => {
    await cloudWatch()
      .send(new DeleteLogGroupCommand({ logGroupName: group }))
      .catch(() => {});
  });

  it("reads the group, its stream and finds it by prefix", async () => {
    const found = await logs("logs_read_log_group", { method: "list", prefix: group });
    expect(found.items.map((item: { name: string }) => item.name)).toEqual([group]);

    const got = await logs("logs_read_log_group", { method: "get", group });
    expect(got).toMatchObject({ name: group });
    expect(new Date(got.creationTime).toISOString()).toBe(got.creationTime);
    expect(got).not.toHaveProperty("retentionInDays");

    const streams = await logs("logs_read_log_group", { method: "streams", group });
    expect(streams.items.map((item: { name: string }) => item.name)).toEqual([stream]);
    expect(new Date(streams.items[0].lastEventTimestamp).toISOString()).toBe(
      streams.items[0].lastEventTimestamp,
    );
  });

  it("pages a stream backward until it runs out of events", async () => {
    const first = await readStream();
    expect(first.items).toHaveLength(PAGE_SIZE);
    expect(first.items[0].message).toBe(`event ${STREAM_EVENTS - 1}`);
    expect(new Date(first.items[0].timestamp).toISOString()).toBe(first.items[0].timestamp);
    expect(first.nextToken).toBeTruthy();

    const second = await readStream(first.nextToken);
    expect(second.items[0].message).toBe(`event ${STREAM_EVENTS - 1 - PAGE_SIZE}`);

    const last = await readStream(second.nextToken);
    expect(last.items).toHaveLength(STREAM_EVENTS - 2 * PAGE_SIZE);
    expect(last.items.at(-1).message).toBe("event 0");
    const end = last.nextToken ? await readStream(last.nextToken) : last;
    expect(end).not.toHaveProperty("nextToken");
  });

  it("reads the events of the whole group, and refuses range options with a stream", async () => {
    const all = await logs("logs_read_event", {
      group,
      filterPattern: `"event ${STREAM_EVENTS - 1}"`,
    });
    expect(all.items.map((item: { message: string }) => item.message)).toEqual([
      `event ${STREAM_EVENTS - 1}`,
    ]);

    const mixed = await failing("logs_read_event", { group, stream, rangeId: "1h" });
    expect(mixed.isError).toBe(true);
    expect(mixed.content[0].text).toContain("without stream");
  });
});

describe("Logs lifecycle", () => {
  const group = `/${uniqueName("mcp-loglife")}`;
  const fn = uniqueName("mcp-logfn");
  const filter = "to-alerts";
  const marker = uniqueName("marker");
  const alertsSource = `import { gunzipSync } from "node:zlib";
export const handler = async (event) => {
  console.log("DELIVERED " + gunzipSync(Buffer.from(event.awslogs.data, "base64")).toString());
};
`;
  const lambda = () => new LambdaClient(viaConsole(region));
  const logs = (name: string, args: object = {}) => data(name, args, LOGS_QUERY);
  const failing = (name: string, args: object = {}) => call(name, args, LOGS_QUERY);
  const filters = async () =>
    (await logs("logs_read_log_group", { method: "subscription_filters", group })).items;

  afterAll(async () => {
    await call("logs_delete_log_group", { groups: [group, `/aws/lambda/${fn}`] }, LOGS_QUERY);
    await lambda()
      .send(new DeleteFunctionCommand({ FunctionName: fn }))
      .catch(() => {});
  });

  it("creates a group with retention, changes it, and refuses a retention AWS refuses", async () => {
    const refused = await failing("logs_create_log_group", { group, retention: 2 });
    expect(refused.isError).toBe(true);
    expect(refused.content[0].text).toContain("retention: Send a valid value for retention.");

    expect(await logs("logs_create_log_group", { group, retention: 7 })).toMatchObject({
      group,
    });
    expect(await logs("logs_read_log_group", { method: "get", group })).toMatchObject({
      retentionInDays: 7,
    });

    const refusedUpdate = await failing("logs_update_log_group", { group, retention: 2 });
    expect(refusedUpdate.isError).toBe(true);
    expect(await logs("logs_read_log_group", { method: "get", group })).toMatchObject({
      retentionInDays: 7,
    });

    await logs("logs_update_log_group", { group, retention: "never" });
    expect(await logs("logs_read_log_group", { method: "get", group })).not.toHaveProperty(
      "retentionInDays",
    );
  });

  it("sends events and reads the errors only, or by pattern", async () => {
    await logs("logs_send_event", { group, message: `${marker} fine` });
    await logs("logs_send_event", { group, message: `${marker} ERROR broke` });

    const errors = await waitFor("error event", async () => {
      const found = await logs("logs_read_event", { group, errorsOnly: true });
      return found.items.length ? found : undefined;
    });
    expect(errors.items.map((item: { message: string }) => item.message)).toEqual([
      `${marker} ERROR broke`,
    ]);

    const byPattern = await logs("logs_read_event", { group, filterPattern: "fine" });
    expect(byPattern.items.map((item: { message: string }) => item.message)).toEqual([
      `${marker} fine`,
    ]);
  });

  it("delivers to a Lambda through a filter and keeps the destination when only the pattern changes", async () => {
    const { arn } = await createTestFunction(lambda(), {
      name: fn,
      source: alertsSource,
      timeout: FUNCTION_TIMEOUT_SECONDS,
    });

    const created = await logs("logs_put_subscription_filter", {
      group,
      filter,
      filterPattern: "nothing-matches-this",
      destinationArn: arn,
    });
    expect(created).toMatchObject({ created: true, destinationArn: arn });

    const changed = await logs("logs_put_subscription_filter", {
      group,
      filter,
      filterPattern: "ERROR",
    });
    expect(changed).toMatchObject({ created: false, filterPattern: "ERROR", destinationArn: arn });
    expect(await filters()).toEqual([
      { name: filter, filterPattern: "ERROR", destinationArn: arn },
    ]);

    await logs("logs_send_event", { group, message: `${marker} ERROR delivered` });
    await waitFor("event in the Lambda log", async () => {
      const found = await logs("logs_read_event", { group: `/aws/lambda/${fn}` });
      return found.items.some((item: { message: string }) =>
        item.message.includes(`${marker} ERROR delivered`),
      )
        ? true
        : undefined;
    });
  });

  it("keeps the distribution of a filter when only its pattern changes", async () => {
    const [{ destinationArn }] = await filters();
    const cloudwatch = new CloudWatchLogsClient(viaConsole(region));
    const name = "keeps-distribution";
    await cloudwatch.send(
      new PutSubscriptionFilterCommand({
        logGroupName: group,
        filterName: name,
        filterPattern: "ERROR",
        destinationArn,
        distribution: "Random",
      }),
    );

    try {
      await logs("logs_put_subscription_filter", { group, filter: name, filterPattern: "WARN" });

      const { subscriptionFilters } = await cloudwatch.send(
        new DescribeSubscriptionFiltersCommand({ logGroupName: group, filterNamePrefix: name }),
      );
      expect(subscriptionFilters?.[0]).toMatchObject({
        filterPattern: "WARN",
        distribution: "Random",
      });
    } finally {
      await call("logs_delete_subscription_filter", { group, filters: [name] }, LOGS_QUERY);
    }
  });

  it("deletes filters and groups, reporting a name that does not exist", async () => {
    const missingFilter = await failing("logs_delete_subscription_filter", {
      group,
      filters: ["no-such-filter", filter],
    });
    expect(missingFilter.isError).toBe(true);
    expect(missingFilter.content[0].text).toContain("no-such-filter");
    expect(await filters()).toEqual([]);

    const missingGroup = await failing("logs_delete_log_group", {
      groups: [`${group}-missing`, group],
    });
    expect(missingGroup.isError).toBe(true);
    expect(missingGroup.content[0].text).toContain(`${group}-missing`);
    const found = await logs("logs_read_log_group", { method: "list", prefix: group });
    expect(found.items).toEqual([]);
  });
});

describe("Step Functions", () => {
  const flow = uniqueName("mcp-sfn-flow");
  const waiter = uniqueName("mcp-sfn-wait");
  const fn = uniqueName("mcp-sfn-fn");
  const input = JSON.stringify({ orderId: "42" });
  const sfn = () => new SFNClient(viaConsole(region));
  const lambda = () => new LambdaClient(viaConsole(region));
  const machines = (name: string, args: object = {}) => data(name, args, STEPFUNCTIONS_QUERY);
  const failing = (name: string, args: object = {}) => call(name, args, STEPFUNCTIONS_QUERY);
  const machineArn = (name: string) =>
    `arn:aws:states:${region}:${ACCOUNT_ID}:stateMachine:${name}`;
  const createMachine = (name: string, definition: object) =>
    sfn().send(
      new CreateStateMachineCommand({
        name,
        definition: JSON.stringify(definition),
        roleArn: SFN_ROLE_ARN,
      }),
    );
  const read = (args: object) => machines("stepfunctions_read_execution", args);
  const finished = (executionArn: string) =>
    waitFor("execution to finish", async () => {
      const execution = await read({ method: "get", execution: executionArn });
      return execution.status === "RUNNING" ? undefined : execution;
    });
  let executionArn: string;

  beforeAll(async () => {
    const { arn } = await createTestFunction(lambda(), {
      name: fn,
      source: "export const handler = async (event) => event;",
      timeout: FUNCTION_TIMEOUT_SECONDS,
    });
    await createMachine(flow, {
      StartAt: "Prepare",
      States: {
        Prepare: { Type: "Pass", Next: "Invoke" },
        Invoke: {
          Type: "Task",
          Resource: LAMBDA_INVOKE,
          Parameters: { FunctionName: arn, "Payload.$": "$" },
          ResultPath: null,
          Next: "Fan",
        },
        Fan: {
          Type: "Parallel",
          ResultPath: null,
          Branches: [
            { StartAt: "First", States: { First: { Type: "Pass", End: true } } },
            { StartAt: "Second", States: { Second: { Type: "Pass", End: true } } },
          ],
          End: true,
        },
      },
    });
    await createMachine(waiter, {
      StartAt: "Pause",
      States: { Pause: { Type: "Wait", Seconds: WAIT_SECONDS, End: true } },
    });
  });

  afterAll(async () => {
    for (const name of [flow, waiter])
      await sfn()
        .send(new DeleteStateMachineCommand({ stateMachineArn: machineArn(name) }))
        .catch(() => {});
    await lambda()
      .send(new DeleteFunctionCommand({ FunctionName: fn }))
      .catch(() => {});
  });

  it("lists and reads the state machines", async () => {
    const { items } = await machines("stepfunctions_read_state_machine", { method: "list" });
    expect(items.map((item: { name: string }) => item.name)).toEqual(
      expect.arrayContaining([flow, waiter]),
    );

    const got = await machines("stepfunctions_read_state_machine", {
      method: "get",
      stateMachine: flow,
    });
    expect(JSON.parse(got.definition).StartAt).toBe("Prepare");
  });

  it("starts a run and shows its steps, with the branches under their parent", async () => {
    const started = await machines("stepfunctions_start_execution", { stateMachine: flow, input });
    executionArn = started.execution;
    expect(await finished(executionArn)).toMatchObject({ status: "SUCCEEDED", input });

    const { items } = await read({ method: "steps", execution: executionArn });
    const names = items.map((item: { name: string }) => item.name);
    expect(names.slice(0, 2)).toEqual(["Prepare", "Invoke"]);
    const fan = items.find((item: { name: string }) => item.name === "Fan");
    const branches = items.filter((item: { name: string }) => item.name.startsWith("Branch: "));
    expect(branches.map((item: { name: string }) => item.name).sort()).toEqual([
      "Branch: First",
      "Branch: Second",
    ]);
    expect(branches.every((item: { parentId: string }) => item.parentId === fan.id)).toBe(true);
    expect(
      Math.min(...branches.map((item: { name: string }) => names.indexOf(item.name))),
    ).toBeGreaterThan(names.indexOf("Fan"));

    const invoke = items.find((item: { name: string }) => item.name === "Invoke");
    const step = await read({ method: "step", execution: executionArn, stepId: invoke.id });
    expect(JSON.parse(step.parameters)).toMatchObject({ Payload: { orderId: "42" } });
  });

  it("runs again with the same input, and refuses input with fromExecution or over 256 KB", async () => {
    const again = await machines("stepfunctions_start_execution", { fromExecution: executionArn });
    expect(again.stateMachine).toBe(flow);
    expect(await read({ method: "get", execution: again.execution })).toMatchObject({
      input,
    });

    const mixed = await failing("stepfunctions_start_execution", {
      fromExecution: executionArn,
      input: "{}",
    });
    expect(mixed.isError).toBe(true);
    expect(mixed.content[0].text).toContain("Send fromExecution without input or stateMachine.");

    const large = await failing("stepfunctions_start_execution", {
      stateMachine: flow,
      input: JSON.stringify({ x: "y".repeat(INPUT_TOO_LARGE_BYTES) }),
    });
    expect(large.isError).toBe(true);
    expect(large.content[0].text).toContain("Use at most 256 KB: AWS refuses a bigger input.");
  });

  it("stops a running execution once, then says it isn't running", async () => {
    const { execution: running } = await machines("stepfunctions_start_execution", {
      stateMachine: waiter,
    });
    expect(await read({ method: "get", execution: running })).toMatchObject({
      status: "RUNNING",
    });

    await machines("stepfunctions_stop_execution", { execution: running });
    const again = await failing("stepfunctions_stop_execution", { execution: running });
    expect(again.isError).toBe(true);
    expect(again.content[0].text).toMatch(/isn't running \(ABORTED\)\.$/);

    const { items } = await read({ method: "list", stateMachine: waiter, status: "ABORTED" });
    expect(items.map((item: { execution: string }) => item.execution)).toEqual([running]);
  });
});

describe("DocumentDB", () => {
  const cluster = uniqueName("mcp-docdb");
  const docdb = (name: string, args: object = {}) => data(name, args, DOCDB_QUERY);

  afterAll(async () => {
    await call("docdb_delete_cluster", { clusters: [cluster] }, DOCDB_QUERY);
  });

  it(
    "creates a cluster, reads how to connect, and deletes it",
    async () => {
      expect(
        await docdb("docdb_create_cluster", {
          cluster,
          username: "admin1",
          password: "secret999",
        }),
      ).toMatchObject({ cluster });

      const ready = await waitFor(
        "cluster available",
        async () => {
          const row = await docdb("docdb_read_cluster", { method: "get", cluster });
          return row.status === "available" ? row : undefined;
        },
        { timeoutMs: DOCDB_TIMEOUT_MS },
      );
      expect(ready.instances).toHaveLength(1);
      expect(ready.appConnectionString).toContain(`admin1:<password>@${ready.endpoint}`);
      expect(ready.localConnectionString).toContain("admin1:<password>@localhost");
      expect(ready.socatCommand).toContain(`${region}-${cluster}`);

      const listed = await docdb("docdb_read_cluster", { method: "list" });
      expect(listed.items.map((item: { id: string }) => item.id)).toContain(cluster);

      expect(await docdb("docdb_delete_cluster", { clusters: [cluster] })).toMatchObject({
        count: 1,
      });
      const missing = await call("docdb_read_cluster", { method: "get", cluster }, DOCDB_QUERY);
      expect(missing.isError).toBe(true);
      expect(missing.content[0].text).toBe(`Cluster ${cluster} not found.`);
    },
    DOCDB_TIMEOUT_MS + 60_000,
  );
});

describe("RDS", () => {
  const database = uniqueName("mcp-rds");
  const rds = (name: string, args: object = {}) => data(name, args, RDS_QUERY);
  const failing = (name: string, args: object = {}) => call(name, args, RDS_QUERY);
  const waitForStatus = (status: string) =>
    waitFor(
      `${database} to be ${status}`,
      async () => {
        const row = await rds("rds_read_database", { method: "get", database });
        return row.status === status ? row : undefined;
      },
      { timeoutMs: DOCDB_TIMEOUT_MS },
    );
  const canConnect = (host: string, port: number) =>
    new Promise<boolean>((resolve) => {
      const socket = connect({ host, port }, () => {
        socket.destroy();
        resolve(true);
      });
      socket.on("error", () => resolve(false));
    });

  afterAll(async () => {
    await call("rds_delete_database", { databases: [database] }, RDS_QUERY);
  });

  it(
    "creates a database, connects from the dev machine, stops, starts and deletes it with its secret",
    async () => {
      expect(
        await rds("rds_create_database", { database, credentials: "secretsManager" }),
      ).toMatchObject({ database, status: "creating" });

      const ready = await waitForStatus("available");
      const [host, port] = ready.machineEndpoint.split(":");
      expect(ready.machineConnectionUrl).toContain(
        `postgresql://postgres@${ready.machineEndpoint}`,
      );
      expect(ready.appConnectionUrl).toContain(`postgresql://postgres@${ready.endpoint}`);
      expect(ready.masterUserSecretArn).toContain(":secret:rds!db-");
      expect(await canConnect(host, Number(port))).toBe(true);

      const listed = await rds("rds_read_database", { method: "list", search: database });
      expect(listed.items).toEqual([
        expect.objectContaining({ database, engine: "postgres", status: "available" }),
      ]);

      const refused = await failing("rds_update_database", { database, action: "start" });
      expect(refused.isError).toBe(true);
      expect(refused.content[0].text).toBe(
        `Can't start ${database} while it's available. It must be stopped.`,
      );

      await rds("rds_update_database", { database, action: "stop" });
      await waitForStatus("stopped");
      await rds("rds_update_database", { database, action: "start" });
      await waitForStatus("available");

      expect(await rds("rds_delete_database", { databases: [database] })).toMatchObject({
        count: 1,
      });
      const secrets = new SecretsManagerClient(viaConsole(region));
      const secretError = await waitFor("the managed secret to be gone", () =>
        secrets.send(new DescribeSecretCommand({ SecretId: ready.masterUserSecretArn })).then(
          () => undefined,
          (failure: { name?: string }) => failure,
        ),
      );
      expect(secretError.name).toBe("ResourceNotFoundException");

      const missing = await waitFor("the database to be gone", async () => {
        const result = await failing("rds_read_database", { method: "get", database });
        return result.isError ? result : undefined;
      });
      expect(missing.content[0].text).toBe(`Database ${database} not found.`);
    },
    DOCDB_TIMEOUT_MS * 3,
  );
});

describe("Kinesis", () => {
  const stream = uniqueName("mcp-kinesis");
  const fn = uniqueName("mcp-kinesis-fn");
  const kinesis = (name: string, args: object = {}) => data(name, args, KINESIS_QUERY);
  const failing = (name: string, args: object = {}) => call(name, args, KINESIS_QUERY);
  const read = (args: object = {}) => kinesis("kinesis_read_record", { stream, ...args });
  const put = (data: string) =>
    kinesis("kinesis_put_record", { stream, partitionKey: "user-1", data });
  let triggerId = "";

  beforeAll(async () => {
    await createTestFunction(new LambdaClient(viaConsole(region)), {
      name: fn,
      source: "export const handler = async () => ({});",
    });
  });

  afterAll(async () => {
    if (triggerId)
      await call("lambda_delete_trigger", { function: fn, id: triggerId }, KINESIS_QUERY);
    await call("kinesis_delete_stream", { streams: [stream] }, KINESIS_QUERY);
    await new LambdaClient(viaConsole(region))
      .send(new DeleteFunctionCommand({ FunctionName: fn }))
      .catch(() => undefined);
  });

  it("creates a stream, puts records and reads them to the end", async () => {
    const startedAt = new Date(Date.now() - 2_000).toISOString();
    expect(await kinesis("kinesis_create_stream", { stream })).toMatchObject({ stream });

    expect(await put('{"n":1}')).toMatchObject({
      shardId: expect.any(String),
      sequenceNumber: expect.any(String),
    });
    await put('{"n":2}');
    await put("hello");

    const first = await read();
    expect(first.records.map((record: { data: string }) => record.data)).toEqual([
      '{"n":1}',
      '{"n":2}',
      "hello",
    ]);
    expect(first.records[0].kind).toBe("json");
    const end = await read({ nextToken: first.nextToken });
    expect(end.records).toEqual([]);
    expect(end).not.toHaveProperty("nextToken");

    const fromTimestamp = await read({ position: "AT_TIMESTAMP", timestamp: startedAt });
    expect(fromTimestamp.records).toHaveLength(3);
  });

  it("reads records put after an empty Latest read with its nextToken", async () => {
    const latest = await read({ position: "LATEST" });
    expect(latest.records).toEqual([]);
    expect(latest.nextToken).toBeTruthy();

    await put("later");
    const later = await read({ nextToken: latest.nextToken });
    expect(later.records.map((record: { data: string }) => record.data)).toEqual(["later"]);
  });

  it("refuses a record over the stream's size limit", async () => {
    const tooLarge = await failing("kinesis_put_record", {
      stream,
      partitionKey: "user-1",
      data: "x".repeat(1024 * 1024 + 1),
    });
    expect(tooLarge.isError).toBe(true);
    expect(tooLarge.content[0].text).toContain("Must be at most 1048576 bytes.");
  });

  it("adds a trigger once, lists it, and names the stream whose trigger Floci keeps", async () => {
    const added = await kinesis("kinesis_add_trigger", { stream, function: fn });
    triggerId = added.id;
    expect(added).toMatchObject({ stream, function: fn, id: expect.stringMatching(/^mapping:/) });

    const again = await failing("kinesis_add_trigger", { stream, function: fn });
    expect(again.isError).toBe(true);
    expect(again.content[0].text).toContain(ALREADY_TRIGGERED);

    const { triggers } = await kinesis("kinesis_read_stream", { method: "triggers", stream });
    expect(triggers).toEqual([expect.objectContaining({ id: triggerId, function: fn })]);

    expect(await kinesis("kinesis_delete_stream", { streams: [stream] })).toMatchObject({
      count: 1,
      streamsWithTriggers: [stream],
    });
  });
});

describe("S3 Vectors", () => {
  const bucket = uniqueName("mcp-s3vectors");
  const ref = { bucket, index: "products" };
  const s3vectors = (name: string, args: object = {}) => data(name, args, S3VECTORS_QUERY);

  afterAll(async () => {
    await call("s3vectors_delete_index", ref, S3VECTORS_QUERY);
    await call("s3vectors_delete_bucket", { bucket }, S3VECTORS_QUERY);
  });

  it("creates an index, reads the vectors an app wrote, and deletes index then bucket", async () => {
    expect(await s3vectors("s3vectors_create_bucket", { bucket })).toMatchObject({ bucket });
    expect(await s3vectors("s3vectors_create_index", { ...ref, dimension: 2 })).toMatchObject(ref);
    await new S3VectorsClient(viaConsole(region)).send(
      new PutVectorsCommand({
        vectorBucketName: bucket,
        indexName: ref.index,
        vectors: [
          { key: "a", data: { float32: [1, 0] }, metadata: { source: "a.md" } },
          { key: "b", data: { float32: [1, 1] }, metadata: { source: "b.md" } },
        ],
      }),
    );

    const { items } = await s3vectors("s3vectors_read_index", { ...ref, method: "vectors" });
    expect(items).toEqual([
      { key: "a", metadata: { source: "a.md" } },
      { key: "b", metadata: { source: "b.md" } },
    ]);
    const similar = await s3vectors("s3vectors_read_index", {
      ...ref,
      method: "similar",
      key: "a",
    });
    expect(similar.items).toEqual([
      { key: "b", distance: expect.any(Number), metadata: { source: "b.md" } },
    ]);

    const refused = await call("s3vectors_delete_bucket", { bucket }, S3VECTORS_QUERY);
    expect(refused.isError).toBe(true);
    expect(refused.content[0].text).toContain("s3vectors_delete_index");

    expect(await s3vectors("s3vectors_delete_index", ref)).toMatchObject({ deleted: ref.index });
    expect(await s3vectors("s3vectors_delete_bucket", { bucket })).toMatchObject({
      deleted: bucket,
    });
  });
});

describe("KMS", () => {
  const alias = `alias/${uniqueName("mcp-kms")}`;
  const kms = (name: string, args: object = {}) => data(name, args, KMS_QUERY);
  const failing = (name: string, args: object = {}) => call(name, args, KMS_QUERY);
  const tryIt = (key: string, method: string, args: object = {}) =>
    kms("kms_read_key", { method, key, ...args });
  const keys: string[] = [];
  let second = "";
  const create = async (args: object = {}) => {
    const { key } = await kms("kms_create_key", args);
    keys.push(key);
    return key;
  };

  afterAll(async () => {
    await call("kms_delete_alias", { aliases: [alias] }, KMS_QUERY);
    await call("kms_delete_key", { keys, days: 7 }, KMS_QUERY);
  });

  it("encrypts and decrypts with a symmetric key, with and without context", async () => {
    const key = await create({ alias });
    expect((await tryIt(alias, "get")).aliases).toEqual([alias]);

    const { ciphertext } = await tryIt(alias, "encrypt", { input: "hello" });
    expect(await tryIt(key, "decrypt", { input: ciphertext })).toMatchObject({
      plaintext: "hello",
    });

    const context = { env: "dev" };
    const withContext = await tryIt(key, "encrypt", { input: "hi", context });
    expect(await tryIt(key, "decrypt", { input: withContext.ciphertext, context })).toMatchObject({
      plaintext: "hi",
    });
  });

  it("signs and verifies with an RSA key's default algorithm", async () => {
    const key = await create({ type: "asymmetric" });
    const { signature } = await tryIt(key, "sign", { input: "order-1" });
    expect(await tryIt(key, "verify", { input: "order-1", signature })).toMatchObject({
      valid: true,
    });
    const tampered = `${signature.slice(0, 10)}${signature[10] === "A" ? "B" : "A"}${signature.slice(11)}`;
    expect(await tryIt(key, "verify", { input: "order-1", signature: tampered })).toMatchObject({
      valid: false,
    });
    expect((await tryIt(key, "get")).publicKey).toContain("BEGIN PUBLIC KEY");
  });

  it("creates an HMAC key from its type and generates / verifies a MAC", async () => {
    const key = await create({ type: "hmac" });
    expect((await tryIt(key, "get")).spec).toBe("HMAC_224");
    const { mac } = await tryIt(key, "generate_mac", { input: "m" });
    expect(await tryIt(key, "verify_mac", { input: "m", mac })).toMatchObject({ valid: true });
  });

  it("updates the description and the enabled state", async () => {
    const [key] = keys;
    expect(await kms("kms_update_key", { key, description: "orders" })).toMatchObject({
      description: "orders",
    });
    expect(await kms("kms_update_key", { key, enabled: false })).toMatchObject({
      state: "Disabled",
    });
    expect(await kms("kms_update_key", { key, enabled: true })).toMatchObject({ state: "Enabled" });
  });

  it("moves an alias to another key only with replace", async () => {
    second = await create();
    const taken = await failing("kms_put_alias", { alias, key: second });
    expect(taken.isError).toBe(true);

    expect(await kms("kms_put_alias", { alias, key: second, replace: true })).toMatchObject({
      created: false,
    });
    expect((await tryIt(second, "get")).aliases).toEqual([alias]);

    const again = await failing("kms_put_alias", { alias, key: second });
    expect(again.content[0].text).toContain("This alias already exists.");

    expect(await kms("kms_delete_alias", { aliases: [alias] })).toMatchObject({ count: 1 });
  });

  it("schedules a deletion and cancels it", async () => {
    const tooSoon = await failing("kms_delete_key", { keys: [second], days: 6 });
    expect(tooSoon.content[0].text).toContain("Must be at least 7 days.");

    expect(await kms("kms_delete_key", { keys: [second], days: 7 })).toMatchObject({ count: 1 });
    expect((await tryIt(second, "get")).state).toBe("PendingDeletion");
    expect(await kms("kms_cancel_key_deletion", { key: second })).toMatchObject({
      state: isFlociNoteShown(CANCEL_DELETION_NOTE, await flociVersion())
        ? KEY_STATES.enabled
        : KEY_STATES.disabled,
    });
  });

  it("reads an RSA key pending deletion without its public key", async () => {
    const key = await create({ type: "asymmetric" });
    expect(await kms("kms_delete_key", { keys: [key], days: 7 })).toMatchObject({ count: 1 });

    const read = await tryIt(key, "get");
    expect(read.state).toBe("PendingDeletion");
    expect(read).not.toHaveProperty("publicKey");
  });
});

describe("CloudFormation", () => {
  const stack = uniqueName("mcp-cfn");
  const broken = uniqueName("mcp-cfn-bad");
  const cfn = (name: string, args: object = {}) => data(name, args, CFN_QUERY);
  const settled = (name: string) =>
    waitFor("stack settled", async () => {
      const row = await cfn("cloudformation_read_stack", { method: "get", stack: name });
      return row.status.endsWith("_IN_PROGRESS") ? undefined : row;
    });

  afterAll(async () => {
    for (const name of [stack, broken])
      await call("cloudformation_delete_stack", { stack: name }, CFN_QUERY);
  });

  it("deploys, reads, finds the owner of a resource and deletes", async () => {
    expect(await cfn("cloudformation_deploy_stack", { stack })).toMatchObject({
      created: true,
      changed: true,
    });
    const created = await settled(stack);
    expect(created.status).toBe("CREATE_COMPLETE");
    expect(created.outputs[0].key).toBe("QueueUrl");

    const { items: resources } = await cfn("cloudformation_read_stack", {
      method: "resources",
      stack,
    });
    const queue = resources.find((row: { type: string }) => row.type === "AWS::SQS::Queue");
    expect(queue.consoleUrl).toContain("/sqs/queues/");

    const { template } = await cfn("cloudformation_read_stack", { method: "template", stack });
    expect(template).toContain("AWS::SQS::Queue");
    expect(await cfn("cloudformation_deploy_stack", { stack: stack, template })).toMatchObject({
      created: false,
      changed: false,
    });
    const noTemplate = await call("cloudformation_deploy_stack", { stack }, CFN_QUERY);
    expect(noTemplate.isError).toBe(true);

    const queueName = queue.physicalId.split("/").at(-1);
    for (const physicalId of [queue.physicalId, queueName]) {
      const { items } = await cfn("cloudformation_read_stack", { method: "owner", physicalId });
      expect(items).toEqual([expect.objectContaining({ stack, logicalId: "Queue" })]);
    }
    expect(
      (await cfn("cloudformation_read_stack", { method: "owner", physicalId: "lc-it-nope" })).items,
    ).toEqual([]);

    const withBroker = JSON.stringify({
      Resources: {
        Queue: { Type: "AWS::SQS::Queue" },
        Broker: {
          Type: "AWS::AmazonMQ::Broker",
          Properties: {
            BrokerName: `${stack}-mq`,
            EngineType: "RABBITMQ",
            EngineVersion: "3.13",
            HostInstanceType: "mq.t3.micro",
            PubliclyAccessible: false,
            DeploymentMode: "SINGLE_INSTANCE",
            Users: [{ Username: "admin", Password: "admin12345678" }],
          },
        },
      },
    });
    expect(
      await cfn("cloudformation_deploy_stack", { stack: stack, template: withBroker }),
    ).toMatchObject({ created: false, changed: true });
    const updated = await settled(stack);
    expect(updated.stubbed).toEqual([{ logicalId: "Broker", type: "AWS::AmazonMQ::Broker" }]);

    expect(await cfn("cloudformation_delete_stack", { stack })).toMatchObject({
      deleted: stack,
    });
  });

  it("keeps the failed events of a stack whose template is wrong", async () => {
    const bad =
      "Resources:\n  Q:\n    Type: AWS::SQS::Queue\n    Properties:\n      QueueName: notfifo\n      FifoQueue: true\n";
    const deployed = await call(
      "cloudformation_deploy_stack",
      { stack: broken, template: bad },
      CFN_QUERY,
    );
    expect(deployed.isError).toBe(true);
    expect(deployed.content[0].text).toMatch(
      /^Stack .+ ended ROLLBACK_COMPLETE\. Delete it before deploying again\.\nQ \(AWS::SQS::Queue\): .*\.fifo/,
    );
    const { items } = await cfn("cloudformation_read_stack", {
      method: "events",
      stack: broken,
      failuresOnly: true,
    });
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((row: { status: string }) => row.status.endsWith("_FAILED"))).toBe(true);
    expect(items[0].reason).toContain(".fifo");
  });
});

describe("Secrets Manager", () => {
  const secret = uniqueName("mcp-secret");
  const functionName = uniqueName("mcp-rotate");
  const sm = (name: string, args: object = {}) => data(name, args, SECRETS_QUERY);
  const failing = (name: string, args: object = {}) => call(name, args, SECRETS_QUERY);
  const valueOf = () => sm("secretsmanager_read_secret", { method: "value", secret });
  const lambda = () => new LambdaClient(viaConsole(region));

  afterAll(async () => {
    await call("secretsmanager_delete_secret", { secrets: [secret] }, SECRETS_QUERY);
    await lambda()
      .send(new DeleteFunctionCommand({ FunctionName: functionName }))
      .catch(() => undefined);
  });

  it("creates a key/value secret and reads the value only through method value", async () => {
    await sm("secretsmanager_create_secret", {
      secret,
      entries: [
        { key: "host", value: "db" },
        { key: "password", value: "s3cret" },
      ],
    });

    const details = await sm("secretsmanager_read_secret", { method: "get", secret });
    expect(details).toMatchObject({ name: secret, rotation: { enabled: false } });
    expect(JSON.stringify(details)).not.toContain("s3cret");
    expect(await valueOf()).toMatchObject({
      type: "keyValue",
      entries: [
        { key: "host", value: "db" },
        { key: "password", value: "s3cret" },
      ],
    });
  });

  it("changes only what is sent", async () => {
    await sm("secretsmanager_update_secret", { secret, description: "the db" });
    expect(await sm("secretsmanager_read_secret", { method: "get", secret })).toMatchObject({
      description: "the db",
    });
    expect((await valueOf()).entries).toHaveLength(2);

    await sm("secretsmanager_update_secret", { secret, type: "plaintext", plaintext: " key\n" });
    expect(await valueOf()).toMatchObject({ type: "plaintext", plaintext: " key\n" });
  });

  it("refuses to rotate without a rotation function", async () => {
    const result = await failing("secretsmanager_rotate_secret", { secret });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain(
      "set one with secretsmanager_update_secret rotation.function",
    );
  });

  it("turns rotation on by function name, rotates, then turns it off", async () => {
    const { arn } = await createTestFunction(lambda(), {
      name: functionName,
      source: ROTATION_LAMBDA_SOURCE,
      timeout: FUNCTION_TIMEOUT_SECONDS,
    });
    await sm("secretsmanager_update_secret", {
      secret,
      rotation: { function: functionName, schedule: 1 },
    });
    expect(await sm("secretsmanager_read_secret", { method: "get", secret })).toMatchObject({
      rotation: { enabled: true, function: arn, schedule: 1 },
    });

    await waitFor("the rotation test step to finish", async () => {
      const result = await failing("secretsmanager_rotate_secret", { secret });
      return result.isError ? undefined : result;
    });
    const rotated = await waitFor("the rotated value", async () => {
      const { plaintext } = await valueOf();
      return plaintext?.startsWith("rotated-") ? plaintext : undefined;
    });
    expect(rotated).toMatch(/^rotated-/);

    await sm("secretsmanager_update_secret", { secret, rotation: { enabled: false } });
    expect(await sm("secretsmanager_read_secret", { method: "get", secret })).toMatchObject({
      rotation: { enabled: false },
    });
  });

  it("deletes the secret, which leaves the list", async () => {
    expect(
      await sm("secretsmanager_delete_secret", { secrets: [secret], recoveryDays: 7 }),
    ).toMatchObject({ count: 1 });
    const list = await sm("secretsmanager_read_secret", { method: "list", search: secret });
    expect(list.items).toEqual([]);
  });
});

describe("2026-07-28 client", () => {
  const queue = uniqueName("mcp-modern");

  afterAll(() => call("sqs_delete_queue", { queues: [queue] }));

  it("discovers the server and lists the default tools", async () => {
    const discovered = await modernRpc("server/discover");
    expect(discovered.result.supportedVersions).toContain(MODERN_PROTOCOL_VERSION);

    const listed = await modernRpc("tools/list");
    const names = listed.result.tools.map((tool: { name: string }) => tool.name);
    expect(names.toSorted()).toEqual((await toolNames()).toSorted());
  });

  it("creates, writes, reads and deletes through the tools", async () => {
    await modernData("sqs_create_queue", { queue });
    const { messageId } = await modernData("sqs_send_message", { queue, body: "modern" });
    const peeked = await modernData("sqs_peek_message", { queue });
    expect(peeked.items).toEqual([expect.objectContaining({ messageId, body: "modern" })]);

    await modernData("sqs_delete_queue", { queues: [queue] });
    const { result } = await modernRpc("tools/call", {
      name: "sqs_read_queue",
      arguments: { method: "get", queue },
    });
    expect(result.isError).toBe(true);
  });

  it("keeps a write tool out with read_only=true", async () => {
    const listed = await modernRpc("tools/list", {}, "?read_only=true");
    const names = listed.result.tools.map((tool: { name: string }) => tool.name);
    expect(names).toEqual(await toolNames("?read_only=true"));
    expect(names).not.toContain("sqs_delete_queue");
  });
});

describe("Terraform lifecycle", () => {
  const bucket = uniqueName("mcp-tf");
  const key = "app/terraform.tfstate";
  const fixture = (name: string) =>
    readFileSync(new URL(`../../core/test/services/terraform/fixtures/${name}`, import.meta.url));
  const s3 = () => new S3Client({ ...viaConsole(region), forcePathStyle: true });
  const SECRET = "s3cr3t-value";

  afterAll(async () => {
    await call("s3_delete_bucket", { bucket, emptyFirst: true });
  });

  it("lists, reads, unlocks once and never leaks a secret", async () => {
    await data("s3_create_bucket", { bucket });
    const client = s3();
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: fixture("terraform-1.17.2-state.json"),
      }),
    );
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: lockKeyOf(key),
        Body: fixture("terraform-1.17.2-lock.json"),
      }),
    );
    const texts: string[] = [];
    const read = async (args: object) => {
      const result = await call("terraform_read_state", args);
      texts.push(result.content[0].text);
      expect(result.isError, result.content[0].text).toBeFalsy();
      return result.structuredContent!;
    };

    const listed = await read({ method: "list" });
    expect(listed.items).toEqual(
      expect.arrayContaining([expect.objectContaining({ bucket, key, lock: expect.anything() })]),
    );
    const { lock } = await read({ method: "get", bucket, key });
    await read({ method: "resources", bucket, key });

    const unlocked = await call("terraform_force_unlock", { bucket, key, lockId: lock.id });
    texts.push(unlocked.content[0].text);
    expect(unlocked.structuredContent).toMatchObject({ bucket, key, unlocked: true });
    await expect(
      client.send(new HeadObjectCommand({ Bucket: bucket, Key: lockKeyOf(key) })),
    ).rejects.toThrow();

    const again = await call("terraform_force_unlock", { bucket, key, lockId: lock.id });
    expect(again.isError).toBe(true);
    expect(again.content[0].text).toContain("Not locked");
    expect(texts.join("\n")).not.toContain(SECRET);
  });
});

describe("EC2 lifecycle", () => {
  const userData = "#!/bin/bash\necho 'xin chào' > /tmp/hello";
  const ec2 = (name: string, args: object = {}) => data(name, args, EC2_QUERY);
  let instance = "";

  const read = () => ec2("ec2_read_instance", { method: "get", instance });
  const waitForState = (state: string) =>
    waitFor(`${instance} to be ${state}`, async () => {
      const found = await read();
      return found.state === state ? found : undefined;
    });

  afterAll(async () => {
    if (instance) await call("ec2_terminate_instance", { instance }, EC2_QUERY);
  }, EC2_LIFECYCLE_TIMEOUT_MS);

  it(
    "launches, runs the actions and reads a terminated instance",
    async () => {
      const { items } = await ec2("ec2_read_image");
      expect(
        items.some(
          (image: { description?: string }) => image.description === "Amazon Linux 2023 AMI",
        ),
      ).toBe(true);

      const name = uniqueName("mcp-ec2");
      ({ instance } = await ec2("ec2_launch_instance", { name, userData }));
      expect(instance).toMatch(/^i-/);
      expect((await read()).name).toBe(name);
      expect((await read()).userData).toBe(userData);
      await waitForState("running");

      const refused = await call("ec2_start_instance", { instance }, EC2_QUERY);
      expect(refused.isError).toBe(true);
      expect(refused.content[0].text).toBe(`Can't start ${instance}: the instance is running.`);

      await ec2("ec2_reboot_instance", { instance });
      await waitForState("running");
      await ec2("ec2_stop_instance", { instance });
      await waitForState("stopped");
      await ec2("ec2_start_instance", { instance });
      await waitForState("running");

      await ec2("ec2_terminate_instance", { instance });
      expect((await waitForState("terminated")).instance).toBe(instance);
    },
    EC2_LIFECYCLE_TIMEOUT_MS,
  );
});

describe("EventBridge", () => {
  const bus = uniqueName("mcp-eb");
  const queue = uniqueName("mcp-eb");
  const deadLetterQueue = uniqueName("mcp-eb-dlq");
  const cluster = uniqueName("mcp-eb");
  const family = uniqueName("mcp-eb");
  const defaultRule = uniqueName("mcp-eb");
  const rule = uniqueName("mcp-eb");
  const missingBus = uniqueName("mcp-eb-missing");
  const group = uniqueName("mcp-eb");
  const doomedGroup = uniqueName("mcp-eb");
  const schedule = uniqueName("mcp-eb");
  const doomedSchedule = uniqueName("mcp-eb");
  const emptySchedule = uniqueName("mcp-eb");
  const pattern = { source: ["app.orders"] };
  const eb = (name: string, args: object = {}) => data(name, args, EVENTBRIDGE_QUERY);
  const failing = (name: string, args: object = {}) => call(name, args, EVENTBRIDGE_QUERY);
  const readRule = (name: string, onBus = bus) =>
    eb("eventbridge_read_rule", { method: "get", bus: onBus, rule: name });
  const peeked = async (marker: string) =>
    (await data("sqs_peek_message", { queue }, EVENTBRIDGE_QUERY)).items.some(
      (message: { body: string }) => message.body.includes(marker),
    );
  let ecs: ECSClient;
  let taskArn: string | undefined;

  beforeAll(() => {
    ecs = new ECSClient(viaConsole(region));
  });

  afterAll(async () => {
    await call("eventbridge_delete_rule", { rules: [defaultRule] }, EVENTBRIDGE_QUERY);
    await call("eventbridge_delete_bus", { buses: [bus] }, EVENTBRIDGE_QUERY);
    await call("eventbridge_delete_schedule_group", { group }, EVENTBRIDGE_QUERY);
    await call("eventbridge_delete_schedule_group", { group: doomedGroup }, EVENTBRIDGE_QUERY);
    await call("sqs_delete_queue", { queues: [queue, deadLetterQueue] }, EVENTBRIDGE_QUERY);
    await ecs.send(new DeleteClusterCommand({ cluster })).catch(() => undefined);
    if (taskArn)
      await ecs
        .send(new DeregisterTaskDefinitionCommand({ taskDefinition: taskArn }))
        .catch(() => undefined);
  });

  it("creates a bus, refuses to delete the default bus and keeps its rules", async () => {
    expect(await eb("eventbridge_create_bus", { bus })).toMatchObject({ bus });
    expect(
      (await eb("eventbridge_read_bus", { method: "list" })).items.map(
        (item: { bus: string }) => item.bus,
      ),
    ).toContain(bus);

    await eb("eventbridge_put_rule", { rule: defaultRule, eventPattern: pattern });
    const refused = await failing("eventbridge_delete_bus", { buses: ["default"] });
    expect(refused.isError).toBe(true);
    expect(refused.structuredContent?.failures).toEqual([`default: ${DEFAULT_BUS_DELETE_MESSAGE}`]);
    expect(await readRule(defaultRule, "default")).toMatchObject({ rule: defaultRule });
  });

  it("infers the rule type, creates, then edits one field and keeps the rest", async () => {
    const empty = await failing("eventbridge_put_rule", { bus, rule });
    expect(empty.content[0].text).toContain("Send eventPattern or scheduleExpression.");

    const created = await eb("eventbridge_put_rule", { bus, rule, eventPattern: pattern });
    expect(created).toMatchObject({ rule, created: true });

    const edited = await eb("eventbridge_put_rule", { bus, rule, description: "Orders" });
    expect(edited.created).toBe(false);
    expect(await readRule(rule)).toMatchObject({
      type: "pattern",
      description: "Orders",
      eventPattern: pattern,
    });
  });

  it("tests a pattern against a sample event", async () => {
    const event = { source: "app.orders", "detail-type": "OrderCreated", detail: {} };

    expect(await eb("eventbridge_test_pattern", { pattern, event })).toMatchObject({
      matched: true,
    });
    expect(
      await eb("eventbridge_test_pattern", { pattern, event: { ...event, source: "other" } }),
    ).toMatchObject({ matched: false });
  });

  it("delivers to an SQS target by name until the rule is disabled", async () => {
    await eb("sqs_create_queue", { queue });
    const { id } = await eb("eventbridge_add_target", { bus, rule, kind: "sqs", target: queue });
    expect((await readRule(rule)).targets).toMatchObject([{ id, kind: "sqs" }]);

    const sent = uniqueName("evt");
    const send = (marker: string) =>
      eb("eventbridge_put_event", {
        bus,
        source: "app.orders",
        detailType: "OrderCreated",
        detail: { marker },
      });
    expect(await send(sent)).toHaveProperty("eventId");
    await expect.poll(() => peeked(sent), { timeout: POLL_TIMEOUT_MS }).toBe(true);

    await eb("eventbridge_set_rule_state", { bus, rules: [rule], enabled: false });
    expect((await readRule(rule)).state).toBe("DISABLED");
    const skipped = uniqueName("evt");
    await send(skipped);
    await new Promise((resolve) => setTimeout(resolve, NO_DELIVERY_WAIT_MS));
    expect(await peeked(skipped)).toBe(false);
  });

  it("adds a transformer and a dead-letter queue to the same target, keeping what isn't sent", async () => {
    await eb("sqs_create_queue", { queue: deadLetterQueue });
    await eb("eventbridge_set_rule_state", { bus, rules: [rule], enabled: true });
    const template = '{"marker": <marker>}';
    await eb("eventbridge_add_target", {
      bus,
      rule,
      kind: "sqs",
      target: queue,
      inputPathsMap: { marker: "$.detail.marker" },
      inputTemplate: template,
      deadLetterQueue,
      retryAttempts: 0,
    });
    await eb("eventbridge_add_target", { bus, rule, kind: "sqs", target: queue });
    const [target] = (await readRule(rule)).targets;
    expect(target).toMatchObject({
      inputPathsMap: { marker: "$.detail.marker" },
      inputTemplate: template,
      retryAttempts: 0,
    });
    expect(target.deadLetterQueue).toContain(deadLetterQueue);

    const marker = uniqueName("evt");
    await eb("eventbridge_put_event", {
      bus,
      source: "app.orders",
      detailType: "OrderCreated",
      detail: { marker },
    });
    await expect
      .poll(() => peeked(`{"marker": "${marker}"}`), { timeout: POLL_TIMEOUT_MS })
      .toBe(true);

    await eb("eventbridge_add_target", {
      bus,
      rule,
      kind: "sqs",
      target: queue,
      inputTemplate: "",
      deadLetterQueue: "",
    });
    const [cleared] = (await readRule(rule)).targets;
    expect(cleared.inputTemplate).toBeUndefined();
    expect(cleared.deadLetterQueue).toBeUndefined();
  });

  it("refuses an event for a missing bus and a rule that targets its own bus", async () => {
    const missing = await failing("eventbridge_put_event", {
      bus: missingBus,
      detailType: "OrderCreated",
    });
    expect(missing.isError).toBe(true);
    expect(missing.content[0].text).toBe(`Event bus ${missingBus} not found.`);

    const own = await failing("eventbridge_add_target", {
      bus,
      rule,
      kind: "eventbus",
      target: bus,
    });
    expect(own.isError).toBe(true);
    expect(own.content[0].text).toContain(SELF_TARGET_MESSAGE);
  });

  it("gives an ECS target the default subnet when none is sent", async () => {
    await ecs.send(new CreateClusterCommand({ clusterName: cluster }));
    const { taskDefinition } = await ecs.send(
      new RegisterTaskDefinitionCommand({
        family,
        requiresCompatibilities: ["FARGATE"],
        networkMode: "awsvpc",
        cpu: "256",
        memory: "512",
        containerDefinitions: [{ name: "main", image: BUSYBOX, essential: true }],
      }),
    );
    taskArn = taskDefinition?.taskDefinitionArn;

    await eb("eventbridge_add_target", {
      bus,
      rule,
      kind: "ecs",
      target: cluster,
      taskFamily: family,
      taskRevision: taskDefinition?.revision,
    });
    const { targets } = await readRule(rule);
    const ecsTarget = targets.find((target: { kind: string }) => target.kind === "ecs");

    expect(ecsTarget.ecs.taskDefinition).toBe(`${family}:${taskDefinition?.revision}`);
    expect(ecsTarget.ecs.subnets.length).toBeGreaterThan(0);

    await eb("eventbridge_remove_target", { bus, rule, ids: [ecsTarget.id] });
    expect((await readRule(rule)).targets).toHaveLength(1);
  });

  it("deletes a rule with its targets and a bus with its rules", async () => {
    await eb("eventbridge_delete_rule", { bus, rules: [rule] });
    expect(await failing("eventbridge_read_rule", { method: "get", bus, rule })).toMatchObject({
      isError: true,
    });

    await eb("eventbridge_put_rule", { bus, rule, eventPattern: pattern });
    await eb("eventbridge_delete_bus", { buses: [bus] });
    expect(
      (await eb("eventbridge_read_bus", { method: "list" })).items.map(
        (item: { bus: string }) => item.bus,
      ),
    ).not.toContain(bus);
  });

  it(
    "delivers a recurring schedule to an SQS queue until it is disabled",
    async () => {
      expect(await eb("eventbridge_create_schedule_group", { group })).toMatchObject({ group });

      const marker = uniqueName("tick");
      const created = await eb("eventbridge_put_schedule", {
        group,
        schedule,
        rateValue: 1,
        targetKind: "sqs",
        target: queue,
        input: { marker },
      });
      expect(created).toMatchObject({ schedule, created: true });
      await expect
        .poll(() => peeked(marker), {
          timeout: SCHEDULE_DELIVERY_TIMEOUT_MS,
          interval: SCHEDULE_POLL_INTERVAL_MS,
        })
        .toBe(true);

      await eb("eventbridge_set_schedule_state", { group, schedules: [schedule], enabled: false });
      const read = await eb("eventbridge_read_schedule", { method: "get", group, schedule });
      expect(read).toMatchObject({ state: "DISABLED", expression: "rate(1 minute)" });
      expect(read.target).toMatchObject({ kind: "sqs", input: { marker } });
    },
    SCHEDULE_TEST_TIMEOUT_MS,
  );

  it("refuses a schedule without a time, then edits only the cron and keeps the rest", async () => {
    const empty = await failing("eventbridge_put_schedule", {
      group,
      schedule: emptySchedule,
      targetKind: "sqs",
      target: queue,
    });
    expect(empty.isError).toBe(true);
    expect(empty.content[0].text).toContain("Send atTime, rateValue or cron.");

    const edited = await eb("eventbridge_put_schedule", {
      group,
      schedule,
      cron: "0 9 ? * MON-FRI *",
    });
    expect(edited.created).toBe(false);
    expect(await eb("eventbridge_read_schedule", { method: "get", group, schedule })).toMatchObject(
      {
        expression: "cron(0 9 ? * MON-FRI *)",
        state: "DISABLED",
        target: { kind: "sqs" },
      },
    );
  });

  it("deletes a group with its schedules and refuses to delete the default group", async () => {
    await eb("eventbridge_create_schedule_group", { group: doomedGroup });
    await eb("eventbridge_put_schedule", {
      group: doomedGroup,
      schedule: doomedSchedule,
      cron: "0 9 ? * MON-FRI *",
      targetKind: "sqs",
      target: queue,
    });
    await eb("eventbridge_delete_schedule_group", { group: doomedGroup });

    const gone = await failing("eventbridge_read_schedule", {
      method: "get",
      group: doomedGroup,
      schedule: doomedSchedule,
    });
    expect(gone.isError).toBe(true);

    const refused = await failing("eventbridge_delete_schedule_group", { group: "default" });
    expect(refused.isError).toBe(true);
    expect(refused.content[0].text).toMatch(DEFAULT_GROUP_REFUSED);
  });

  it("deletes a schedule by name", async () => {
    expect(await eb("eventbridge_delete_schedule", { group, schedules: [schedule] })).toMatchObject(
      { count: 1 },
    );
    expect((await eb("eventbridge_read_schedule", { method: "list", group })).items).toHaveLength(
      0,
    );
  });
});

describe("Cognito lifecycle", () => {
  const poolName = uniqueName("mcp-cognito");
  const domainPrefix = uniqueName("mcp-cognito");
  const cognito = (name: string, args: object = {}) => data(name, args, COGNITO_QUERY);
  let userPool = "";
  let emailPool = "";
  let fixedPool = "";

  afterAll(async () => {
    const created = [userPool, emailPool, fixedPool].filter(Boolean);
    if (created.length)
      await call("cognito_delete_user_pool", { userPools: created }, COGNITO_QUERY);
  });

  it("creates a pool and reads its users", async () => {
    userPool = (await cognito("cognito_create_user_pool", { name: poolName })).userPool;
    expect(userPool).toBeTruthy();

    expect((await cognito("cognito_read_user", { method: "list", userPool })).items).toEqual([]);
  });

  it("creates a pool with fixed IDs, and keeps the client when its name is used again", async () => {
    const poolId = `${region}_${uniqueName("mcp").replace(/[^A-Za-z0-9]/g, "")}`;
    const name = uniqueName("mcp-web");
    fixedPool = (
      await cognito("cognito_create_user_pool", {
        name: uniqueName("mcp-cognito-fixed"),
        poolId,
        clientNamesAsIds: true,
      })
    ).userPool;
    expect(fixedPool).toBe(poolId);

    const { client } = await cognito("cognito_create_client", { userPool: fixedPool, name });
    expect(client).toBe(name);

    const again = await call("cognito_create_client", { userPool: fixedPool, name }, COGNITO_QUERY);
    expect(again.isError).toBe(true);
    expect(again.content[0].text).toBe(clientIdTakenError(name));
  });

  it("creates a domain once, refuses a second one and deletes it", async () => {
    expect(
      await cognito("cognito_update_user_pool", { userPool, domain: domainPrefix }),
    ).toMatchObject({ userPool, updated: ["domain"] });

    const again = await call(
      "cognito_update_user_pool",
      { userPool, domain: domainPrefix },
      COGNITO_QUERY,
    );
    expect(again.isError).toBe(true);
    expect(again.content[0].text).toBe(DOMAIN_EXISTS_ERROR);

    expect(await cognito("cognito_update_user_pool", { userPool, domain: null })).toMatchObject({
      updated: ["domain"],
    });
  });

  it("refuses user changes before writing, then disables and deletes the user", async () => {
    const username = uniqueName("ann");
    await cognito("cognito_create_user", {
      userPool,
      username,
      temporaryPassword: "Temp#12345",
    });
    const nameOf = async () =>
      (await cognito("cognito_read_user", { method: "get", userPool, username })).attributes.name;

    const mixed = await call(
      "cognito_update_user",
      { userPool, username, attributes: { name: "Ann" }, deleteAttributes: ["sub"] },
      COGNITO_QUERY,
    );
    expect(mixed.isError).toBe(true);
    expect(mixed.content[0].text).toBe(attributeLockedError("sub"));
    expect(await nameOf()).toBeUndefined();

    const confirm = await call(
      "cognito_update_user",
      { userPool, username, confirm: true },
      COGNITO_QUERY,
    );
    expect(confirm.isError).toBe(true);
    expect(confirm.content[0].text).toBe(userNotWaitingError(username));

    expect(
      await cognito("cognito_update_user", {
        userPool,
        username,
        attributes: { name: "Ann" },
        enabled: false,
      }),
    ).toMatchObject({ updated: ["attributes", "enabled"] });
    expect(await nameOf()).toBe("Ann");
    expect(await cognito("cognito_read_user", { method: "get", userPool, username })).toMatchObject(
      { enabled: false },
    );

    expect(await cognito("cognito_sign_out_user", { userPool, username })).toMatchObject({
      username,
    });
    expect(await cognito("cognito_delete_user", { userPool, usernames: [username] })).toMatchObject(
      { count: 1 },
    );
  });

  it("creates a client, keeps its flows when only the name changes and locks the secret setting", async () => {
    const created = await cognito("cognito_create_client", {
      userPool,
      name: uniqueName("web"),
      authFlows: ["ALLOW_USER_PASSWORD_AUTH", "ALLOW_REFRESH_TOKEN_AUTH"],
    });
    const client = created.client;
    expect(client).toBeTruthy();

    const renamed = uniqueName("renamed");
    await cognito("cognito_update_client", { userPool, client, name: renamed });
    expect(await cognito("cognito_read_client", { method: "get", userPool, client })).toMatchObject(
      {
        name: renamed,
        authFlows: expect.arrayContaining(["ALLOW_USER_PASSWORD_AUTH"]),
      },
    );

    const secret = await call(
      "cognito_update_client",
      { userPool, client, generateSecret: true },
      COGNITO_QUERY,
    );
    expect(secret.isError).toBe(true);
    expect(secret.content[0].text).toBe("The client secret setting can't change after creation.");

    expect(await cognito("cognito_delete_client", { userPool, clients: [client] })).toMatchObject({
      count: 1,
    });
  });

  it("gives a client secret only on method secret", async () => {
    const { client } = await cognito("cognito_create_client", {
      userPool,
      name: uniqueName("confidential"),
      generateSecret: true,
    });
    const read = await cognito("cognito_read_client", { method: "get", userPool, client });
    expect(read).toMatchObject({ hasSecret: true });
    expect(read).not.toHaveProperty("secret");
    expect(
      await cognito("cognito_read_client", { method: "secret", userPool, client }),
    ).toMatchObject({ client, secret: expect.any(String) });
    await cognito("cognito_delete_client", { userPool, clients: [client] });
  });

  it("creates a group and adds the same users twice without an error", async () => {
    const group = uniqueName("admin");
    const usernames = [uniqueName("ann"), uniqueName("bob")];
    for (const username of usernames)
      await cognito("cognito_create_user", { userPool, username, temporaryPassword: "Temp#12345" });

    expect(await cognito("cognito_create_group", { userPool, group })).toMatchObject({ group });
    for (const _ of [1, 2])
      expect(
        await cognito("cognito_add_group_member", { userPool, group, usernames }),
      ).toMatchObject({ count: 2 });

    expect(
      await cognito("cognito_remove_group_member", { userPool, group, usernames: [usernames[0]] }),
    ).toMatchObject({ count: 1 });
    expect(await cognito("cognito_delete_group", { userPool, groups: [group] })).toMatchObject({
      count: 1,
    });
  });

  it("puts an OIDC provider, keeps its mapping on update and refuses a locked attribute", async () => {
    const identityProvider = uniqueName("corp").replaceAll("_", "-");
    const idp = "https://idp.example.com";
    const provider = {
      userPool,
      identityProvider,
      type: "OIDC",
      clientId: "corp-id",
      clientSecret: "corp-secret",
      issuer: idp,
      authorizeUrl: `${idp}/auth`,
      tokenUrl: `${idp}/token`,
      attributesUrl: `${idp}/me`,
      jwksUri: `${idp}/jwks`,
    };
    const read = () =>
      cognito("cognito_read_identity_provider", { method: "get", userPool, identityProvider });

    expect(
      await cognito("cognito_put_identity_provider", {
        ...provider,
        mapping: { name: "full_name" },
      }),
    ).toMatchObject({ created: true, identityProvider });
    expect(await read()).toMatchObject({ mapping: { name: "full_name" }, hasClientSecret: true });
    expect(JSON.stringify(await read())).not.toContain("corp-secret");
    expect(
      await cognito("cognito_read_identity_provider", {
        method: "secret",
        userPool,
        identityProvider,
      }),
    ).toMatchObject({ clientSecret: "corp-secret" });

    expect(
      await cognito("cognito_put_identity_provider", {
        userPool,
        identityProvider,
        scopes: "openid email",
      }),
    ).toMatchObject({ created: false });
    expect(await read()).toMatchObject({ scopes: "openid email", mapping: { name: "full_name" } });

    const locked = await call(
      "cognito_put_identity_provider",
      { userPool, identityProvider, mapping: { sub: "id" } },
      COGNITO_QUERY,
    );
    expect(locked.isError).toBe(true);
    expect(locked.content[0].text).toBe(mappingAttributeInvalidError("sub"));

    expect(
      await cognito("cognito_delete_identity_provider", {
        userPool,
        identityProviders: [identityProvider],
      }),
    ).toMatchObject({ count: 1 });
  });

  it("signs in through the new-password challenge in an email pool, then refuses a disabled user", async () => {
    emailPool = (
      await cognito("cognito_create_user_pool", {
        name: uniqueName("mcp-cognito-email"),
        signInWith: "email",
      })
    ).userPool;
    const { client } = await cognito("cognito_create_client", {
      userPool: emailPool,
      name: uniqueName("web"),
      authFlows: ["ALLOW_USER_PASSWORD_AUTH", "ALLOW_REFRESH_TOKEN_AUTH"],
    });
    const email = `${uniqueName("ann")}@example.com`;
    const group = uniqueName("admin");
    await cognito("cognito_create_user", {
      userPool: emailPool,
      email,
      temporaryPassword: COGNITO_TEMP_PASSWORD,
    });
    const signIn = (args: object) =>
      cognito("cognito_sign_in_user", { userPool: emailPool, client, ...args });

    const challenge = await signIn({ username: email, password: COGNITO_TEMP_PASSWORD });
    expect(challenge).toMatchObject({ challenge: NEW_PASSWORD_CHALLENGE });
    expect(challenge.session).toBeTruthy();
    expect(challenge.username).not.toBe(email);
    expect(challenge).not.toHaveProperty("idToken");

    const signedIn = await signIn({
      username: challenge.username,
      session: challenge.session,
      newPassword: COGNITO_NEW_PASSWORD,
    });
    expect(signedIn.idToken.split(".")).toHaveLength(3);
    expect(signedIn.accessToken).toBeTruthy();
    expect(signedIn.refreshToken).toBeTruthy();
    expect(new Date(signedIn.expiresAt).getTime()).toBeGreaterThan(Date.now());
    expect(signedIn.claims.idToken.payload.sub).toBeTruthy();
    expect(signedIn.groups).toBeUndefined();
    expect(
      await cognito("cognito_read_user_pool", { method: "get", userPool: emailPool }),
    ).toMatchObject({ signInWith: "email", issuer: signedIn.claims.idToken.payload.iss });

    await cognito("cognito_create_group", { userPool: emailPool, group });
    for (const _ of [1, 2])
      await cognito("cognito_add_group_member", {
        userPool: emailPool,
        group,
        usernames: [challenge.username],
      });
    expect(await signIn({ username: email, password: COGNITO_NEW_PASSWORD })).toMatchObject({
      groups: [group],
    });

    await cognito("cognito_update_user", {
      userPool: emailPool,
      username: challenge.username,
      enabled: false,
    });
    const disabled = await call(
      "cognito_sign_in_user",
      { userPool: emailPool, client, username: email, password: COGNITO_NEW_PASSWORD },
      COGNITO_QUERY,
    );
    expect(disabled.isError).toBe(true);
    expect(disabled.content[0].text).toContain(USER_DISABLED_MESSAGE);
  });

  it("reads the pool, then reports a trigger whose function was deleted", async () => {
    const fn = uniqueName("mcp-cognito-fn");
    const readPool = () => cognito("cognito_read_user_pool", { method: "get", userPool });

    expect(await cognito("cognito_read_user_pool", { method: "list" })).toMatchObject({
      items: expect.arrayContaining([expect.objectContaining({ userPool, name: poolName })]),
    });
    const before = await readPool();
    expect(before).toMatchObject({ userPool, name: poolName, signInWith: "username" });
    expect(before.jwksUrl.fromMachine).toContain(`/${userPool}/`);
    expect(before.triggers).toBeUndefined();

    await cognito("lambda_create_function", { function: fn });
    await cognito("cognito_update_user_pool", { userPool, triggers: { PreAuthentication: fn } });
    const attached = await readPool();
    expect(attached.triggers.PreAuthentication).toContain(`:function:${fn}`);
    expect(attached.notFound).toBeUndefined();

    await cognito("lambda_delete_function", { functions: [fn] });
    expect((await readPool()).notFound).toEqual(["PreAuthentication"]);

    await cognito("cognito_update_user_pool", { userPool, triggers: { PreAuthentication: "" } });
    expect((await readPool()).triggers).toBeUndefined();
  });

  it("deletes the pool, and lists an ID that is already gone", async () => {
    expect(await cognito("cognito_delete_user_pool", { userPools: [userPool] })).toMatchObject({
      count: 1,
    });

    const gone = await call("cognito_delete_user_pool", { userPools: [userPool] }, COGNITO_QUERY);
    expect(gone.isError).toBe(true);
    expect(gone.structuredContent).toMatchObject({ count: 0 });
  });
});

describe("API Gateway", () => {
  const functionName = uniqueName("mcp-apigw");
  const authorizerFunction = uniqueName("mcp-apigw");
  const poolIds: string[] = [];
  const restName = uniqueName("mcp-apigw");
  const httpName = uniqueName("mcp-apigw");
  const apiIds: string[] = [];
  const apigw = (name: string, args: object = {}) => data(name, args, APIGATEWAY_QUERY);
  const failing = (name: string, args: object = {}) => call(name, args, APIGATEWAY_QUERY);
  let lambda: LambdaClient;
  let cognito: CognitoIdentityProviderClient;

  const poolWithToken = async () => {
    const { UserPool } = await cognito.send(
      new CreateUserPoolCommand({ PoolName: uniqueName("mcp-apigw-pool") }),
    );
    const poolId = UserPool!.Id!;
    poolIds.push(poolId);
    return { poolId, token: await idTokenOfNewUser(cognito, poolId) };
  };

  beforeAll(async () => {
    lambda = new LambdaClient(viaConsole(region));
    cognito = new CognitoIdentityProviderClient(viaConsole(region));
    await createTestFunction(lambda, {
      name: authorizerFunction,
      source: AUTHORIZER_SOURCE,
      timeout: FUNCTION_TIMEOUT_SECONDS,
    });
    await createTestFunction(lambda, {
      name: functionName,
      source: `export const handler = async () => ({ statusCode: 200, body: "${LAMBDA_REPLY}" });`,
      timeout: FUNCTION_TIMEOUT_SECONDS,
    });
  });

  afterAll(async () => {
    for (const api of apiIds) await call("apigateway_delete_api", { api }, APIGATEWAY_QUERY);
    for (const name of [functionName, authorizerFunction])
      await lambda.send(new DeleteFunctionCommand({ FunctionName: name })).catch(() => {});
    for (const poolId of poolIds)
      await cognito.send(new DeleteUserPoolCommand({ UserPoolId: poolId })).catch(() => {});
  });

  it("builds and tests a REST API: resource, method, stage, test, edit, delete", async () => {
    const created = await apigw("apigateway_create_api", { type: "REST", name: restName });
    const api = created.api as string;
    apiIds.push(api);
    expect(created).toMatchObject({ type: "REST" });

    const root = (await apigw("apigateway_read_api", { method: "resources", api })).items[0]
      .resource;
    const items = await apigw("apigateway_create_resource", {
      api,
      parent: root,
      pathPart: "items",
    });
    expect(items.path).toBe("/items");
    const child = await apigw("apigateway_create_resource", {
      api,
      parent: items.resource,
      pathPart: "{id}",
    });
    expect(child.path).toBe("/items/{id}");

    const put = { api, resource: items.resource, httpMethod: "GET", function: functionName };
    expect(await apigw("apigateway_put_method", put)).toMatchObject({ created: true });
    expect(await apigw("apigateway_create_stage", { api, stage: "dev" })).toMatchObject({
      stage: "dev",
      invokeUrl: expect.stringContaining(api),
    });

    const test = await apigw("apigateway_test_method", {
      api,
      resource: items.resource,
      httpMethod: "GET",
    });
    expect(test).toMatchObject({ status: 200, body: LAMBDA_REPLY, stage: "dev" });
    expect(test.logsUrl).toContain(functionName);

    const again = await apigw("apigateway_put_method", put);
    expect(again).toMatchObject({ created: false });
    expect(again).not.toHaveProperty("failures");

    const refused = await failing("apigateway_delete_resource", { api, resource: items.resource });
    expect(refused.isError).toBe(true);
    expect(refused.content[0].text).toContain(HAS_CHILDREN_REASON);

    expect(await apigw("apigateway_delete_api", { api })).toMatchObject({ deleted: api });
  });

  it("names the input to send when a method has no integration target", async () => {
    const created = await apigw("apigateway_create_api", { type: "REST", name: restName });
    const api = created.api as string;
    apiIds.push(api);
    const root = (await apigw("apigateway_read_api", { method: "resources", api })).items[0]
      .resource;

    const refused = await failing("apigateway_put_method", {
      api,
      resource: root,
      httpMethod: "GET",
    });
    expect(refused.isError).toBe(true);
    expect(refused.content[0].text).toContain("function: Send a valid value for function.");
  });

  it("quick-creates an HTTP API that answers on its invoke URL", async () => {
    const created = await apigw("apigateway_create_api", {
      type: "HTTP",
      name: httpName,
      function: functionName,
    });
    const api = created.api as string;
    apiIds.push(api);

    const { invokeUrl } = (await apigw("apigateway_read_api", { method: "stages", api })).items[0];
    const response = await fetch(invokeUrl);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe(LAMBDA_REPLY);
  });

  it("keeps the timeout and the method of an integration when only the URL changes", async () => {
    const created = await apigw("apigateway_create_api", { type: "REST", name: restName });
    const api = created.api as string;
    apiIds.push(api);
    const root = (await apigw("apigateway_read_api", { method: "resources", api })).items[0]
      .resource;
    const { resource } = await apigw("apigateway_create_resource", {
      api,
      parent: root,
      pathPart: "keep",
    });
    const rest = new APIGatewayClient(viaConsole(region));
    const method = { restApiId: api, resourceId: resource, httpMethod: "GET" };
    const TIMEOUT_MS = 7000;
    await rest.send(new PutMethodCommand({ ...method, authorizationType: "NONE" }));
    await rest.send(
      new PutIntegrationCommand({
        ...method,
        type: "HTTP_PROXY",
        integrationHttpMethod: "POST",
        uri: "http://example.com/a",
        timeoutInMillis: TIMEOUT_MS,
      }),
    );

    await apigw("apigateway_put_method", {
      api,
      resource,
      httpMethod: "GET",
      integration: "http",
      url: "http://example.com/b",
    });

    expect(await rest.send(new GetIntegrationCommand(method))).toMatchObject({
      uri: "http://example.com/b",
      httpMethod: "POST",
      timeoutInMillis: TIMEOUT_MS,
    });
  });

  it("starts a fresh integration when a Lambda integration switches to HTTP", async () => {
    const created = await apigw("apigateway_create_api", { type: "REST", name: restName });
    const api = created.api as string;
    apiIds.push(api);
    const root = (await apigw("apigateway_read_api", { method: "resources", api })).items[0]
      .resource;
    const { resource } = await apigw("apigateway_create_resource", {
      api,
      parent: root,
      pathPart: "switch",
    });
    const rest = new APIGatewayClient(viaConsole(region));
    const method = { restApiId: api, resourceId: resource, httpMethod: "GET" };
    const TIMEOUT_MS = 7000;
    const DEFAULT_TIMEOUT_MS = 29000;
    await apigw("apigateway_put_method", {
      api,
      resource,
      httpMethod: "GET",
      integration: "lambda",
      function: functionName,
    });
    const first = await rest.send(new GetIntegrationCommand(method));
    await rest.send(
      new PutIntegrationCommand({
        ...method,
        type: "AWS_PROXY",
        integrationHttpMethod: "POST",
        uri: first.uri,
        timeoutInMillis: TIMEOUT_MS,
      }),
    );

    await apigw("apigateway_put_method", {
      api,
      resource,
      httpMethod: "GET",
      integration: "http",
      url: "http://example.com/switched",
    });

    expect(await rest.send(new GetIntegrationCommand(method))).toMatchObject({
      type: "HTTP_PROXY",
      uri: "http://example.com/switched",
      timeoutInMillis: DEFAULT_TIMEOUT_MS,
    });
  });

  it("keeps the timeout of a Lambda integration when only the function changes", async () => {
    const created = await apigw("apigateway_create_api", { type: "REST", name: restName });
    const api = created.api as string;
    apiIds.push(api);
    const root = (await apigw("apigateway_read_api", { method: "resources", api })).items[0]
      .resource;
    const { resource } = await apigw("apigateway_create_resource", {
      api,
      parent: root,
      pathPart: "keeplambda",
    });
    const rest = new APIGatewayClient(viaConsole(region));
    const method = { restApiId: api, resourceId: resource, httpMethod: "GET" };
    const TIMEOUT_MS = 7000;
    await apigw("apigateway_put_method", {
      api,
      resource,
      httpMethod: "GET",
      integration: "lambda",
      function: functionName,
    });
    const first = await rest.send(new GetIntegrationCommand(method));
    await rest.send(
      new PutIntegrationCommand({
        ...method,
        type: "AWS_PROXY",
        integrationHttpMethod: "POST",
        uri: first.uri,
        timeoutInMillis: TIMEOUT_MS,
      }),
    );

    await apigw("apigateway_put_method", {
      api,
      resource,
      httpMethod: "GET",
      integration: "lambda",
      function: authorizerFunction,
    });

    const after = await rest.send(new GetIntegrationCommand(method));
    expect(after.uri).toContain(authorizerFunction);
    expect(after.timeoutInMillis).toBe(TIMEOUT_MS);
  });

  it("keeps the method of an HTTP route integration when only the URL changes", async () => {
    const created = await apigw("apigateway_create_api", { type: "HTTP", name: httpName });
    const api = created.api as string;
    apiIds.push(api);
    const http = new ApiGatewayV2Client(viaConsole(region));
    const { IntegrationId } = await http.send(
      new CreateIntegrationCommand({
        ApiId: api,
        IntegrationType: "HTTP_PROXY",
        IntegrationUri: "http://example.com/a",
        IntegrationMethod: "GET",
        PayloadFormatVersion: "1.0",
      }),
    );
    const { RouteId } = await http.send(
      new CreateRouteCommand({
        ApiId: api,
        RouteKey: "GET /keep",
        Target: `integrations/${IntegrationId}`,
      }),
    );

    await apigw("apigateway_update_route", {
      api,
      route: RouteId,
      integration: "http",
      url: "http://example.com/b",
    });

    expect(
      await http.send(new GetHttpIntegrationCommand({ ApiId: api, IntegrationId })),
    ).toMatchObject({ IntegrationUri: "http://example.com/b", IntegrationMethod: "GET" });
  });

  it("tests an HTTP API route by key and by ID through $default", async () => {
    const created = await apigw("apigateway_create_api", { type: "HTTP", name: httpName });
    const api = created.api as string;
    apiIds.push(api);
    const route = await apigw("apigateway_create_route", {
      api,
      method: "GET",
      path: "/items/{id}",
      function: functionName,
    });

    for (const ref of ["GET /items/{id}", route.route as string]) {
      const test = await apigw("apigateway_test_method", {
        api,
        route: ref,
        pathParams: { id: "1" },
      });
      expect(test).toMatchObject({ status: 200, body: LAMBDA_REPLY, stage: "$default" });
      expect(test.logsUrl).toContain(functionName);
    }

    const noRoute = await failing("apigateway_test_method", { api });
    expect(noRoute.isError).toBe(true);
    expect(noRoute.content[0].text).toContain(
      "Send route (route ID or key, like GET /orders/{id}) for an HTTP API.",
    );

    const ws = await apigw("apigateway_create_api", {
      type: "WebSocket",
      name: uniqueName("mcp-apigw"),
    });
    apiIds.push(ws.api as string);
    const onWebSocket = await failing("apigateway_test_method", { api: ws.api, route: "$default" });
    expect(onWebSocket.isError).toBe(true);
    expect(onWebSocket.content[0].text).toContain(
      "apigateway_test_method works on REST and HTTP APIs, not WebSocket APIs.",
    );
  });

  it("HTTP routes: create, edit only the authorization, refuse a TOKEN authorizer, delete", async () => {
    const created = await apigw("apigateway_create_api", { type: "HTTP", name: httpName });
    const api = created.api as string;
    apiIds.push(api);

    const route = await apigw("apigateway_create_route", {
      api,
      method: "GET",
      path: "/items/{id}",
      function: functionName,
    });
    expect(route).toMatchObject({ routeKey: "GET /items/{id}" });

    const edited = await apigw("apigateway_update_route", {
      api,
      route: route.route,
      authorization: "AWS_IAM",
    });
    expect(edited).toMatchObject({ route: route.route, routeKey: "GET /items/{id}" });
    expect(edited).not.toHaveProperty("failures");
    expect((await apigw("apigateway_read_api", { method: "routes", api })).items).toEqual([
      expect.objectContaining({
        route: route.route,
        integration: "lambda",
        authorization: "AWS_IAM",
      }),
    ]);

    const refused = await failing("apigateway_create_authorizer", {
      api,
      name: "token",
      type: "TOKEN",
      function: authorizerFunction,
    });
    expect(refused.isError).toBe(true);
    expect(refused.content[0].text).toContain(authorizerTypesMessage("HTTP"));

    expect(await apigw("apigateway_delete_route", { api, route: route.route })).toMatchObject({
      deleted: route.route,
    });
    expect((await apigw("apigateway_read_api", { method: "routes", api })).items).toHaveLength(0);
    expect(await apigw("apigateway_delete_api", { api })).toMatchObject({ deleted: api });
  });

  it("REST authorizers: TOKEN and Cognito on a method, user pool swap, type locked", async () => {
    const api = (await apigw("apigateway_create_api", { type: "REST", name: restName }))
      .api as string;
    apiIds.push(api);
    const root = (await apigw("apigateway_read_api", { method: "resources", api })).items[0]
      .resource;
    const { resource, path } = await apigw("apigateway_create_resource", {
      api,
      parent: root,
      pathPart: "items",
    });
    await apigw("apigateway_put_method", {
      api,
      resource,
      httpMethod: "GET",
      function: functionName,
    });
    await apigw("apigateway_create_stage", { api, stage: "dev" });
    const useAuthorization = (authorization: string) =>
      apigw("apigateway_put_method", { api, resource, httpMethod: "GET", authorization });
    const status = async (token?: string) =>
      (
        await apigw("apigateway_test_method", {
          api,
          resource,
          httpMethod: "GET",
          ...(token && { headers: { Authorization: token } }),
        })
      ).status;

    const tokenAuthorizer = await apigw("apigateway_create_authorizer", {
      api,
      name: "token",
      type: "TOKEN",
      function: authorizerFunction,
    });
    expect(await useAuthorization(tokenAuthorizer.authorizer as string)).toMatchObject({
      created: false,
    });
    expect(await status()).toBe(UNAUTHORIZED);
    expect(await status(ALLOW_TOKEN)).toBe(200);

    const inUse = await failing("apigateway_delete_authorizer", {
      api,
      authorizer: tokenAuthorizer.authorizer,
    });
    expect(inUse.isError).toBe(true);
    expect(inUse.content[0].text).toContain(`Used by GET ${path}`);

    const first = await poolWithToken();
    const second = await poolWithToken();
    const cognitoAuthorizer = (
      await apigw("apigateway_create_authorizer", {
        api,
        name: "pool",
        type: "COGNITO_USER_POOLS",
        userPool: first.poolId,
      })
    ).authorizer as string;
    await useAuthorization(cognitoAuthorizer);
    expect(await status(first.token)).toBe(200);

    await apigw("apigateway_update_authorizer", {
      api,
      authorizer: cognitoAuthorizer,
      userPool: second.poolId,
    });
    expect(await status(second.token)).toBe(200);
    expect(await status(first.token)).toBe(UNAUTHORIZED);

    const locked = await failing("apigateway_update_authorizer", {
      api,
      authorizer: cognitoAuthorizer,
      type: "TOKEN",
      function: authorizerFunction,
    });
    expect(locked.isError).toBe(true);
    expect(locked.content[0].text).toContain(AUTHORIZER_TYPE_LOCKED);

    expect(
      await apigw("apigateway_delete_authorizer", { api, authorizer: tokenAuthorizer.authorizer }),
    ).toMatchObject({ deleted: tokenAuthorizer.authorizer });
    expect(await apigw("apigateway_delete_api", { api })).toMatchObject({ deleted: api });
  });

  it("WebSocket routes: two-way stays on, only $connect takes an authorizer", async () => {
    const created = await apigw("apigateway_create_api", { type: "WebSocket", name: httpName });
    const api = created.api as string;
    apiIds.push(api);

    const route = await apigw("apigateway_create_route", {
      api,
      routeKey: "$default",
      function: functionName,
      twoWay: true,
    });
    const stuck = await failing("apigateway_update_route", {
      api,
      route: route.route,
      twoWay: false,
    });
    expect(stuck.isError).toBe(true);
    expect(stuck.content[0].text).toContain("Floci keeps replying once twoWay is on.");

    const authorizer = await apigw("apigateway_create_authorizer", {
      api,
      name: "request",
      type: "REQUEST",
      function: authorizerFunction,
    });
    const refused = await failing("apigateway_create_route", {
      api,
      routeKey: "$disconnect",
      function: functionName,
      authorization: authorizer.authorizer,
    });
    expect(refused.isError).toBe(true);
    expect(refused.content[0].text).toContain(CONNECT_ONLY_AUTHORIZER);

    expect(await apigw("apigateway_delete_api", { api })).toMatchObject({ deleted: api });
  });
});

describe("ElastiCache", () => {
  const cluster = uniqueName("mcp-cache");
  const cache = (name: string, args: object = {}) =>
    data(name, { cluster, ...args }, ELASTICACHE_QUERY);
  const failing = (name: string, args: object = {}) =>
    call(name, { cluster, ...args }, ELASTICACHE_QUERY);
  const getKey = (key: string, args: object = {}) =>
    cache("elasticache_read_key", { method: "get", key, ...args });

  beforeAll(async () => {
    expect(await data("elasticache_create_cluster", { cluster }, ELASTICACHE_QUERY)).toMatchObject({
      cluster,
    });
    await waitFor("ElastiCache cluster to answer through MCP", async () => {
      const result = await failing("elasticache_read_cluster", { method: "get" });
      return result.structuredContent?.serverInfo ? result.structuredContent : undefined;
    });
  });

  afterAll(async () => {
    await call("elasticache_delete_cluster", { clusters: [cluster] }, ELASTICACHE_QUERY);
  });

  it("gets the cluster with how to connect", async () => {
    const details = await cache("elasticache_read_cluster", { method: "get" });
    expect(details.connectionString).toMatch(/^redis:\/\/.+:\d+$/);
    expect(details.serverInfo.engine).toBe("valkey");
  });

  it("edits a hash field by field, then its ttl", async () => {
    await cache("elasticache_create_key", {
      key: "user:1",
      type: "hash",
      field: "name",
      value: "Vu",
    });
    await cache("elasticache_update_key", {
      key: "user:1",
      change: { operation: "setField", field: "role", value: "dev" },
    });
    expect((await getKey("user:1")).items).toEqual(
      expect.arrayContaining([{ field: "role", value: "dev" }]),
    );

    await cache("elasticache_update_key", {
      key: "user:1",
      change: { operation: "deleteFields", fields: ["role"] },
    });
    expect(await cache("elasticache_update_key", { key: "user:1", ttl: 600 })).toMatchObject({
      ttl: 600,
    });
    const hash = await getKey("user:1");
    expect(hash.items).toEqual([{ field: "name", value: "Vu" }]);
    expect(hash.ttl).toBeGreaterThan(590);
  });

  it("lists keys by pattern a page at a time", async () => {
    for (let index = 0; index < ELASTICACHE_KEY_COUNT; index++) {
      await cache("elasticache_create_key", { key: `lc:${index}`, type: "string", value: "x" });
    }
    const first = await cache("elasticache_read_key", {
      method: "list",
      pattern: "lc:*",
      limit: ELASTICACHE_PAGE,
    });
    const second = await cache("elasticache_read_key", {
      method: "list",
      pattern: "lc:*",
      limit: ELASTICACHE_PAGE,
      nextToken: first.nextToken,
    });
    const keys = [...first.items, ...second.items].map(({ key }: { key: string }) => key);
    expect([first.items.length, second.items.length]).toEqual([
      ELASTICACHE_PAGE,
      ELASTICACHE_KEY_COUNT - ELASTICACHE_PAGE,
    ]);
    expect(new Set(keys).size).toBe(ELASTICACHE_KEY_COUNT);
    expect(second.nextToken).toBeUndefined();
    expect(first.truncated ?? second.truncated).toBeUndefined();
  });

  it("reads a long list a page at a time", async () => {
    await cache("elasticache_create_key", { key: "queue", type: "list", value: "0" });
    for (let index = 1; index < ELASTICACHE_LIST_LENGTH; index++) {
      await cache("elasticache_update_key", {
        key: "queue",
        change: { operation: "push", value: String(index), end: "tail" },
      });
    }
    const sizes: number[] = [];
    let nextToken: string | undefined;
    do {
      const listPage = await getKey("queue", { limit: ELASTICACHE_PAGE, nextToken });
      sizes.push(listPage.items.length);
      nextToken = listPage.nextToken;
    } while (nextToken);
    expect(sizes).toEqual([
      ELASTICACHE_PAGE,
      ELASTICACHE_PAGE,
      ELASTICACHE_LIST_LENGTH - 2 * ELASTICACHE_PAGE,
    ]);
  });

  it("warns when the change removed the key before its ttl", async () => {
    await cache("elasticache_create_key", { key: "solo", type: "hash", field: "a", value: "1" });
    const result = await cache("elasticache_update_key", {
      key: "solo",
      change: { operation: "deleteFields", fields: ["a"] },
      ttl: 60,
    });
    expect(result.warning).toBe("The change removed the key, so ttl was not set.");
  });

  it("refuses to change a missing key or member, without creating them", async () => {
    const missingKey = await failing("elasticache_update_key", {
      key: "ghost",
      change: { operation: "setField", field: "a", value: "1" },
    });
    expect(missingKey.content[0].text).toBe("Key ghost not found.");
    expect((await failing("elasticache_read_key", { method: "get", key: "ghost" })).isError).toBe(
      true,
    );

    await cache("elasticache_create_key", { key: "board", type: "zset", value: "alice", score: 1 });
    const missingMember = await failing("elasticache_update_key", {
      key: "board",
      change: { operation: "setScore", member: "bob", score: 2 },
    });
    expect(missingMember.content[0].text).toBe("Member bob not found.");
    expect((await getKey("board")).length).toBe(1);
  });

  it("deletes keys, then flushes the database", async () => {
    const deleted = await call(
      "elasticache_delete_key",
      { cluster, keys: ["user:1", "nope"] },
      ELASTICACHE_QUERY,
    );
    expect(deleted.structuredContent).toMatchObject({ count: 1, failures: ["nope: not found"] });
    await cache("elasticache_flush_database");
    const left = await cache("elasticache_read_key", { method: "list" });
    expect(left.items).toEqual([]);
  });

  it("deletes the cluster and names a missing one", async () => {
    const missing = uniqueName("mcp-cache-missing");
    const result = await call(
      "elasticache_delete_cluster",
      { clusters: [cluster, missing] },
      ELASTICACHE_QUERY,
    );
    expect(result.structuredContent).toMatchObject({
      count: 1,
      failures: [`${missing}: Cluster ${missing} not found.`],
    });
  });
});

describe("ECS", () => {
  const cluster = uniqueName("mcp-ecs");
  const family = uniqueName("mcp-ecs-td");
  const service = "web";
  const ecs = (name: string, args: object = {}) => data(name, args, ECS_QUERY);
  let revision: number;

  const inactiveFamilies = async () => {
    const families: string[] = [];
    let nextToken: string | undefined;
    do {
      const listed = await ecs("ecs_read_task_definition", {
        method: "list",
        status: "INACTIVE",
        nextToken,
      });
      families.push(...listed.items);
      nextToken = listed.nextToken;
    } while (nextToken);
    return families;
  };

  beforeAll(async () => {
    expect(await ecs("ecs_create_cluster", { cluster })).toMatchObject({ cluster });
    const json = { ...JSON.parse(newTaskDefinitionText(region)), family };
    ({ revision } = await ecs("ecs_register_task_definition", { json }));
  });

  afterAll(async () => {
    await call("ecs_delete_service", { cluster, services: [service] }, ECS_QUERY);
    for (const tool of ["ecs_deregister_task_definition", "ecs_delete_task_definition"])
      await call(tool, { family, revisions: [revision] }, ECS_QUERY);
    await call("ecs_delete_cluster", { clusters: [cluster] }, ECS_QUERY);
  });

  it("runs a task with overrides, then reads its exit code and logs", async () => {
    const started = await ecs("ecs_run_task", {
      cluster,
      family,
      overrides: [
        {
          container: "main",
          command: ["sh", "-c", `echo ${ECS_LOG_LINE} $MODE`],
          environment: { MODE: "it" },
        },
      ],
    });
    expect(started.count).toBe(1);
    const [task] = started.tasks;

    const stopped = await waitFor("task to stop", async () => {
      const read = await ecs("ecs_read_task", { method: "get", cluster, task });
      return read.lastStatus === "STOPPED" ? read : undefined;
    });
    expect(stopped).toMatchObject({ family, revision });
    expect(stopped.containers[0]).toMatchObject({
      name: "main",
      exitCode: 0,
      environment: { MODE: "it" },
    });

    const lines = await waitFor("task logs", async () => {
      const logs = await ecs("ecs_read_task", { method: "logs", cluster, task });
      return logs.items.length
        ? logs.items.map(({ message }: { message: string }) => message)
        : undefined;
    });
    expect(lines).toContain(`${ECS_LOG_LINE} it`);
  });

  it("creates a service, scales it to zero without changing its revision, then deletes it", async () => {
    expect(await ecs("ecs_create_service", { cluster, service, family })).toMatchObject({
      service,
    });
    expect(await ecs("ecs_read_service", { method: "get", cluster, service })).toMatchObject({
      desiredCount: 1,
      family,
      revision,
    });

    await ecs("ecs_update_service", { cluster, service, desiredCount: 0 });
    expect(await ecs("ecs_read_service", { method: "get", cluster, service })).toMatchObject({
      desiredCount: 0,
      family,
      revision,
    });
    expect(await ecs("ecs_delete_service", { cluster, services: [service] })).toMatchObject({
      count: 1,
    });
  });

  it("deletes a revision only after it is deregistered, then deletes the cluster", async () => {
    const active = await call(
      "ecs_delete_task_definition",
      { family, revisions: [revision] },
      ECS_QUERY,
    );
    expect(active.isError).toBe(true);
    expect(active.structuredContent?.failures[0]).toContain(ECS_INACTIVE_MESSAGE);

    expect(
      await ecs("ecs_deregister_task_definition", { family, revisions: [revision] }),
    ).toMatchObject({
      count: 1,
    });
    expect(await inactiveFamilies()).toContain(family);
    expect(
      await ecs("ecs_delete_task_definition", { family, revisions: [revision] }),
    ).toMatchObject({
      count: 1,
    });

    await waitFor("cluster without tasks to delete", async () => {
      const deleted = await call("ecs_delete_cluster", { clusters: [cluster] }, ECS_QUERY);
      return deleted.isError ? undefined : deleted.structuredContent;
    });
  });
});

describe("CloudFront", () => {
  const bucket = uniqueName("cf");
  const cf = (name: string, args: object = {}) =>
    data(`cloudfront_${name}`, { distribution, ...args }, CLOUDFRONT_QUERY);
  const failing = async (name: string, args: object = {}) => {
    const result = await call(`cloudfront_${name}`, { distribution, ...args }, CLOUDFRONT_QUERY);
    expect(result.isError).toBe(true);
    return result.content[0].text;
  };
  const get = () => cf("read_distribution", { method: "get" });

  let distribution: string | undefined;
  let localUrl = "";

  beforeAll(async () => {
    await data("s3_create_bucket", { bucket }, CLOUDFRONT_QUERY);
    await data(
      "s3_put_object",
      {
        bucket,
        key: "index.html",
        contentBase64: Buffer.from(CLOUDFRONT_PAGE).toString("base64"),
        contentType: "text/html",
      },
      CLOUDFRONT_QUERY,
    );
    ({ distribution, localUrl } = await cf("create_distribution", { bucket, spa: true }));
  });

  afterAll(async () => {
    if (distribution) {
      const args = { distribution, enabled: false };
      await call("cloudfront_update_distribution", args, CLOUDFRONT_QUERY);
      await call("cloudfront_delete_distribution", { distribution }, CLOUDFRONT_QUERY);
    }
    await call("s3_delete_bucket", { bucket, emptyFirst: true }, CLOUDFRONT_QUERY);
  });

  it("serves the bucket at the local URL, client-side routes included", async () => {
    for (const path of ["", "orders/1"]) {
      const response = await fetch(`${localUrl}${path}`);
      expect(response.status).toBe(200);
      expect(await response.text()).toBe(CLOUDFRONT_PAGE);
    }

    expect(await get()).toMatchObject({ enabled: true, spa: true, origins: [{ bucket }] });
    const { items } = await cf("read_distribution", { method: "list", distribution: undefined });
    expect(items).toContainEqual(expect.objectContaining({ distribution, localUrl }));
  });

  it("routes paths to origins in order", async () => {
    const api = { id: "api", type: "custom", domain: "example.com" };
    expect(await cf("put_origin", api)).toMatchObject({ created: true, id: "api" });
    await cf("put_behavior", { path: "/api/*", originId: "api" });
    expect(await cf("put_behavior", { path: "/static/*" })).toMatchObject({
      created: true,
      behaviors: ["/api/*", "/static/*", "*"],
    });
    expect(await cf("put_behavior", { path: "/static/*", move: "up" })).toMatchObject({
      created: false,
      behaviors: ["/static/*", "/api/*", "*"],
    });

    const { behaviors, origins } = await get();
    expect(behaviors).toEqual([
      {
        path: "/static/*",
        originId: origins[0].id,
        cachePolicy: "Managed-CachingOptimized",
      },
      {
        path: "/api/*",
        originId: "api",
        cachePolicy: "Managed-CachingDisabled",
        originRequestPolicy: "Managed-AllViewerExceptHostHeader",
      },
      {
        path: "*",
        originId: origins[0].id,
        cachePolicy: "Managed-CachingOptimized",
      },
    ]);
  });

  it("refuses what would break the local URL", async () => {
    expect(await failing("put_behavior", { path: "/static/*", move: "up" })).toBe(
      "/static/* is already first.",
    );
    expect(await failing("put_origin", { id: "api", type: "s3", bucket })).toBe(ORIGIN_TYPE_LOCKED);
    expect(await failing("delete_origin", { id: "api" })).toBe("Used by /api/*.");

    const missing = uniqueName("cf-missing");
    const created = await call(
      "cloudfront_create_distribution",
      { bucket: missing },
      CLOUDFRONT_QUERY,
    );
    expect(created.content[0].text).toBe(`Bucket ${missing} doesn't exist.`);
  });

  it("moves an origin to HTTPS on its default port", async () => {
    expect(await cf("put_origin", { id: "api", protocol: "https-only" })).toMatchObject({
      created: false,
    });
    expect((await get()).origins[1]).toEqual({
      id: "api",
      type: "custom",
      domain: "example.com",
      protocol: "https-only",
      port: 443,
    });

    await cf("put_origin", { id: "api", port: 8443 });
    await cf("put_origin", { id: "api", protocol: "https-only", path: "/v2" });
    expect((await get()).origins[1]).toMatchObject({ port: 8443, path: "/v2" });
  });

  it("deletes a behavior, then its origin", async () => {
    await cf("delete_behavior", { path: "/api/*" });
    await cf("delete_origin", { id: "api" });
    const { behaviors, origins } = await get();
    expect(behaviors.map(({ path }: { path: string }) => path)).toEqual(["/static/*", "*"]);
    expect(origins).toHaveLength(1);
  });

  it("invalidates every file at once", async () => {
    const { id, status } = await cf("create_invalidation");
    expect(status).toBe("Completed");
    const { items } = await cf("read_distribution", { method: "invalidations" });
    expect(items).toEqual([{ id, status, createdAt: expect.any(String) }]);
  });

  it("deletes the distribution only once it is disabled", async () => {
    expect(await failing("delete_distribution")).toContain("has not been disabled");

    await cf("update_distribution", { enabled: false });
    expect((await fetch(localUrl)).status).toBe(404);
    expect(await cf("delete_distribution")).toMatchObject({ deleted: distribution });
    expect(await failing("read_distribution", { method: "get" })).toBe(
      `Distribution ${distribution} not found.`,
    );
    distribution = undefined;
  });
});

describe("AppSync", () => {
  const name = uniqueName("mcp-appsync");
  const todo = { id: "1", title: "xin chào" };
  let api = "";
  const gql = (tool: string, args: object = {}) =>
    data(`appsync_${tool}`, { api, ...args }, APPSYNC_QUERY);
  const failing = async (tool: string, args: object = {}) => {
    const result = await call(`appsync_${tool}`, { api, ...args }, APPSYNC_QUERY);
    expect(result.isError).toBe(true);
    return result.content[0].text;
  };
  const query = async (text: string, args: object = {}) =>
    (await gql("run_query", { query: text, ...args })).body;

  beforeAll(async () => {
    await data(
      "dynamodb_create_table",
      { table: name, partitionKey: { name: "id", type: "S" } },
      APPSYNC_QUERY,
    );
    const created = await data("appsync_create_api", { name }, APPSYNC_QUERY);
    expect(created.setupError).toBeUndefined();
    ({ api } = created);
  });

  afterAll(async () => {
    await call("appsync_delete_api", { api }, APPSYNC_QUERY);
    await call("dynamodb_delete_table", { table: name }, APPSYNC_QUERY);
  });

  it("creates an API with the sample schema and a key that works", async () => {
    expect((await gql("read_api", { method: "schema" })).schema.trim()).toBe(STARTER_SCHEMA);
    expect(await query("{ __typename }")).toEqual({ data: { __typename: "Query" } });
  });

  it("writes and reads a table through resolvers, one from the template", async () => {
    expect(await gql("put_data_source", { dataSource: "todos", table: name })).toMatchObject({
      created: true,
    });
    await gql("put_resolver", {
      typeName: "Mutation",
      fieldName: "addTodo",
      code: APPSYNC_PUT_ITEM,
    });
    await gql("put_resolver", { typeName: "Query", fieldName: "getTodo" });

    await query("mutation ($id: ID!, $title: String) { addTodo(id: $id, title: $title) { id } }", {
      variables: todo,
    });
    expect(await query('{ getTodo(id: "1") { id title } }')).toEqual({ data: { getTodo: todo } });
    expect(await failing("run_query", { query: "subscription { onTodo }" })).toBe(
      QUERY_ALERTS.subscription,
    );
  });

  it("keeps the code when only the data source is sent", async () => {
    const field = { typeName: "Query", fieldName: "getTodo" };
    const before = await gql("read_api", { method: "resolvers", ...field });
    expect(before.code).toContain("GetItem");
    await gql("put_data_source", { dataSource: "copy", table: name });
    expect(await gql("put_resolver", { ...field, dataSource: "copy" })).toMatchObject({
      created: false,
    });
    expect(await gql("read_api", { method: "resolvers", ...field })).toEqual({
      ...before,
      dataSource: "copy",
    });
    expect(await failing("put_resolver", { ...field, dataSource: "nope" })).toBe(
      "Data source nope not found.",
    );
    expect(await failing("put_resolver", { typeName: "Query", fieldName: "nope" })).toBe(
      "Query.nope is not in the schema.",
    );
  });

  it("runs a pipeline, then the new code of its function, and protects what it uses", async () => {
    await gql("update_schema", {
      schema: STARTER_SCHEMA.replace("type Query {", "type Query {\n  pipe: String"),
    });
    await gql("put_data_source", { dataSource: "none", type: "NONE" });
    const { functionId } = await gql("create_function", {
      name: "step",
      dataSource: "none",
      code: appsyncStep("one"),
    });
    await gql("put_resolver", {
      typeName: "Query",
      fieldName: "pipe",
      kind: "PIPELINE",
      functionIds: [functionId],
    });
    expect(await query("{ pipe }")).toEqual({ data: { pipe: "one" } });

    await gql("update_function", { functionId, code: appsyncStep("two") });
    expect(await query("{ pipe }")).toEqual({ data: { pipe: "two" } });

    await gql("update_function", {
      functionId,
      runtime: "vtl",
      request: '{ "version": "2018-05-29", "payload": "three" }',
      response: "$util.toJson($ctx.result)",
    });
    expect(await query("{ pipe }")).toEqual({ data: { pipe: "three" } });
    expect(await gql("read_api", { method: "functions", functionId })).toMatchObject({
      runtime: "vtl",
      usedBy: ["Query.pipe"],
    });

    expect(await failing("delete_function", { functionId })).toBe("Used by Query.pipe.");
    expect(await failing("delete_data_source", { dataSource: "none" })).toBe(
      "Used by function step.",
    );
    await gql("delete_resolver", { typeName: "Query", fieldName: "pipe" });
    await gql("delete_function", { functionId });
    expect(await gql("delete_data_source", { dataSource: "none" })).toMatchObject({
      deleted: "none",
    });
  });

  it("adds IAM next to the API key and calls the API with it", async () => {
    const iam = { auth: { type: "AWS_IAM" }, query: "{ __typename }" };
    expect(await failing("run_query", iam)).toBe("This API doesn't use AWS_IAM. It uses API_KEY.");
    await gql("update_api", { additional: ["AWS_IAM"] });
    expect(await gql("read_api", { method: "get" })).toMatchObject({
      authType: "API_KEY",
      additional: ["AWS_IAM"],
    });
    expect((await gql("run_query", iam)).status).toBe(200);

    await gql("update_api", { additional: [] });
    expect((await gql("read_api", { method: "get" })).additional).toBeUndefined();
  });

  it("creates and deletes an API key", async () => {
    const { apiKey, expires } = await gql("create_api_key", { description: "it", days: 1 });
    expect(new Date(expires).getTime()).toBeGreaterThan(Date.now());
    const keys = (await gql("read_api", { method: "api_keys" })).items;
    expect(keys).toContainEqual({ apiKey, description: "it", expires });
    expect(await gql("delete_api_key", { apiKey })).toMatchObject({ deleted: apiKey });
  });

  it("reports what Floci would accept or answer with nothing", async () => {
    const missing = uniqueName("mcp-appsync-missing");
    expect(await failing("read_api", { method: "data_sources", api: missing })).toBe(
      `API ${missing} not found.`,
    );
    expect(await failing("put_data_source", { dataSource: "ghost", table: missing })).toContain(
      missing,
    );
    expect(
      await failing("put_resolver", {
        typeName: "Query",
        fieldName: "pipe",
        kind: "PIPELINE",
        functionIds: ["nope"],
      }),
    ).toBe("Function nope not found.");
    const { errors } = await query("query A { __typename }", { operationName: "Nope" });
    expect(errors[0].message).toContain("Nope");
  });
});

describe("Amazon MQ", () => {
  const name = uniqueName("mcp-mq");
  const signIn = { broker: name, username: "lcit", password: "lc-it-password-1" };
  const mq = (tool: string, args: object = {}) =>
    data(`mq_${tool}`, { ...signIn, ...args }, MQ_QUERY);
  const failing = async (tool: string, args: object = {}) => {
    const result = await call(`mq_${tool}`, { ...signIn, ...args }, MQ_QUERY);
    expect(result.isError).toBe(true);
    return result.content[0].text;
  };
  const readBroker = () => data("mq_read_broker", { method: "get", broker: name }, MQ_QUERY);

  beforeAll(async () => {
    const created = await mq("create_broker");
    expect(created).toMatchObject({ name });
    expect(await failing("read_queue")).toContain(`Broker ${created.broker} is not running`);
    await waitFor("broker to run", async () => {
      const { state } = await readBroker();
      return state === "RUNNING" ? state : undefined;
    });
  });

  afterAll(async () => {
    const broker = await call("mq_read_broker", { method: "get", broker: name }, MQ_QUERY);
    await call("mq_delete_broker", { brokers: [name] }, MQ_QUERY);
    const group = broker.structuredContent?.logGroup;
    if (group) await call("logs_delete_log_group", { groups: [group] }, MQ_QUERY);
  });

  it("publishes to a queue and peeks without taking the message", async () => {
    expect(await mq("create_queue", { queue: "jobs" })).toMatchObject({ queue: "jobs" });
    const exchanges = (await mq("read_exchange")).items;
    expect(exchanges).toContainEqual({ exchange: "amq.default", type: "direct", durable: true });

    const message = { routingKey: "jobs", payload: '{"orderId":1}' };
    expect(await mq("publish_message", message)).toMatchObject({ routed: true });
    const lost = await mq("publish_message", { ...message, routingKey: "nowhere" });
    expect(lost).toMatchObject({ routed: false, warning: expect.stringContaining("routing key") });

    const peeked = { payload: message.payload, routingKey: "jobs", exchange: "amq.default" };
    const first = (await mq("peek_message", { queue: "jobs" })).items;
    expect(first).toEqual([expect.objectContaining({ ...peeked, redelivered: false })]);
    const second = (await mq("peek_message", { queue: "jobs" })).items;
    expect(second).toEqual([expect.objectContaining({ ...peeked, redelivered: true })]);
  });

  it("marks a long payload RabbitMQ cut, also in text with multi-byte characters", async () => {
    await mq("create_queue", { queue: "long" });
    await mq("publish_message", { routingKey: "long", payload: "日".repeat(20_000) });
    const [message] = (await mq("peek_message", { queue: "long" })).items;
    expect(message.truncated).toBe(true);
    await data("mq_delete_queue", { ...signIn, queues: ["long"] }, MQ_QUERY);
  });

  it("counts the messages after a few seconds, then purges them", async () => {
    await waitFor("message count", async () => {
      const [queue] = (await mq("read_queue")).items;
      return queue.messages === 1 ? queue : undefined;
    });
    expect(await mq("purge_queue", { queue: "jobs" })).toMatchObject({ purged: "jobs" });
    expect((await mq("peek_message", { queue: "jobs" })).items).toEqual([]);
  });

  it("says what is wrong with a name or password", async () => {
    expect(await failing("read_queue", { password: "wrong" })).toBe("Wrong username or password");
    expect(await failing("peek_message", { queue: "typo" })).toBe(
      "The queue or exchange doesn't exist",
    );
    expect(await failing("create_queue", { queue: "jobs" })).toBe(
      "A queue with this name already exists",
    );
    expect(await failing("read_queue", { broker: `${name}-typo` })).toBe(
      `Broker ${name}-typo not found.`,
    );
  });

  it("deletes queues, then the broker", async () => {
    const queues = await call("mq_delete_queue", { ...signIn, queues: ["jobs", "typo"] }, MQ_QUERY);
    expect(queues.structuredContent).toMatchObject({
      count: 1,
      failures: ["typo: The queue or exchange doesn't exist"],
    });
    expect(await data("mq_reboot_broker", { broker: name }, MQ_QUERY)).toBeDefined();

    const { logGroup } = await readBroker();
    const deleted = await call("mq_delete_broker", { brokers: [name, "typo"] }, MQ_QUERY);
    expect(deleted.structuredContent).toMatchObject({
      count: 1,
      failures: [expect.stringContaining("Broker not found: typo")],
    });
    expect(
      (await call("mq_read_broker", { method: "get", broker: name }, MQ_QUERY)).content[0].text,
    ).toBe(`Broker ${name} not found.`);
    await call("logs_delete_log_group", { groups: [logGroup] }, MQ_QUERY);
  });
});

describe("an answer matches what is in Floci", () => {
  const name = uniqueName("mcp-true");
  const all = (tool: string, args: object = {}) => data(tool, args, ALL_SERVICES);
  const failing = async (tool: string, args: object = {}) => {
    const result = await call(tool, args, ALL_SERVICES);
    expect(result.isError, JSON.stringify(result.structuredContent)).toBe(true);
    return result.structuredContent ?? result.content[0].text;
  };

  afterAll(async () => {
    await call("sqs_delete_queue", { queues: [name, `${name}-dlq`] });
    await call("dynamodb_delete_table", { table: name });
    await call("eventbridge_delete_rule", { rules: [name] }, ALL_SERVICES);
    await call("s3_empty_bucket", { bucket: name });
    await call("s3_delete_bucket", { bucket: name });
  });

  it("refuses a field it doesn't know instead of creating something else", async () => {
    expect(await failing("logs_create_log_group", { group: name, retentionInDays: 7 })).toContain(
      'Unrecognized key: "retentionInDays"',
    );
    expect(await failing("logs_read_log_group", { method: "get", group: name })).toContain(
      "not found",
    );
  });

  it("moves failed messages to a dead-letter queue set by name", async () => {
    await all("sqs_create_queue", { queue: name });
    await all("sqs_create_queue", { queue: `${name}-dlq` });
    await all("sqs_update_queue", {
      queue: name,
      settings: { visibilityTimeout: 0 },
      deadLetter: { deadLetterTargetArn: `${name}-dlq`, maxReceiveCount: 1 },
    });
    await all("sqs_send_message", { queue: name, body: "poison" });

    const [moved] = await waitFor("message in the dead-letter queue", async () => {
      await all("sqs_poll_message", { queue: name });
      const { items } = await all("sqs_peek_message", { queue: `${name}-dlq` });
      return items.length ? items : undefined;
    });
    expect(moved.body).toBe("poison");

    const typo = { deadLetterTargetArn: `${name}-typo` };
    expect(await failing("sqs_update_queue", { queue: name, deadLetter: typo })).toBe(
      `Queue ${name}-typo not found. Did you mean: ${name}?`,
    );
  });

  it("reads the progress of a redrive", async () => {
    const { taskHandle } = await all("sqs_start_redrive", { queue: `${name}-dlq` });

    const [task] = await waitFor("the redrive to move the message", async () => {
      const { tasks } = await all("sqs_read_queue", { method: "redrive", queue: `${name}-dlq` });
      return tasks[0]?.moved >= 1 ? tasks : undefined;
    });
    expect(task).toMatchObject({
      taskHandle,
      status: expect.any(String),
      toMove: expect.any(Number),
    });
  });

  it("never falls back to a queue of the same name in another region", async () => {
    const elsewhere = `arn:aws:sqs:${region === "eu-west-3" ? "eu-west-1" : "eu-west-3"}:${ACCOUNT_ID}:${name}`;

    expect(await failing("sqs_delete_queue", { queues: [elsewhere] })).toMatchObject({
      count: 0,
      failures: [`${elsewhere}: Queue ${elsewhere} not found.`],
    });
    expect(await all("sqs_read_queue", { method: "get", queue: name })).toMatchObject({ name });
  });

  it("deletes the queues that exist and names the others", async () => {
    expect(
      await failing("sqs_delete_queue", { queues: [`${name}-typo`, `${name}-dlq`] }),
    ).toMatchObject({
      count: 1,
      failures: [`${name}-typo: Queue ${name}-typo not found. Did you mean: ${name}?`],
    });
  });

  it("imports nothing when one item doesn't fit an index", async () => {
    await all("dynamodb_create_table", {
      table: name,
      partitionKey: { name: "id", type: "S" },
      indexes: [
        {
          name: "byStatus",
          partitionKey: { name: "status", type: "S" },
          sortKey: { name: "", type: "S" },
        },
      ],
    });
    const items = Array.from({ length: 30 }, (_, index) => ({
      id: `o${index + 1}`,
      status: index === 28 ? 5 : "open",
    }));

    expect(await failing("dynamodb_import_item", { table: name, items })).toBe(
      'Item 29: The partition key "status" of index byStatus must be a String. Nothing was written.',
    );
    expect((await all("dynamodb_read_item", { method: "scan", table: name })).items).toEqual([]);
    expect(
      await failing("dynamodb_delete_item", { table: name, items: [{ id: "none" }] }),
    ).toMatchObject({ count: 0, failures: ["id = none: Item not found."] });
  });

  it("refuses a target that isn't there and doesn't count what it didn't remove", async () => {
    await all("eventbridge_put_rule", { rule: name, scheduleExpression: "rate(1 day)" });
    const topicArn = `arn:aws:sns:${region}:${ACCOUNT_ID}:${name}`;

    expect(
      await failing("eventbridge_add_target", { rule: name, kind: "sqs", target: topicArn }),
    ).toBe(`Queue ${topicArn} not found.`);
    expect(await failing("eventbridge_remove_target", { rule: name, ids: ["none"] })).toMatchObject(
      { count: 0, failures: [`none: Target none not found on rule ${name}.`] },
    );
    expect(await failing("eventbridge_delete_bus", { buses: [name] })).toMatchObject({ count: 0 });
    expect(await failing("ses_delete_email", { id: name })).toBe(`Email ${name} not found.`);
    expect(await failing("cloudformation_delete_stack", { stack: name })).toBe(
      `Stack ${name} not found.`,
    );
  });

  it("refuses an authorizer on a user pool that isn't there", async () => {
    const { api } = await all("apigateway_create_api", { name, type: "REST" });
    const userPool = `${region}_nopool`;
    const refused = await failing("apigateway_create_authorizer", {
      api,
      name: "pool",
      type: "COGNITO_USER_POOLS",
      userPool,
    });
    await all("apigateway_delete_api", { api });

    expect(refused).toBe(`User pool ${userPool} not found: send its ID or ARN.`);
  });

  it("keeps a field of the AppSync schema while a resolver uses it", async () => {
    const { api } = await all("appsync_create_api", { name });
    try {
      const schema = "type Query { a: String }\ntype Mutation { b: String }";
      await all("appsync_update_schema", { api, schema });
      await all("appsync_put_data_source", { api, dataSource: "none", type: "NONE" });
      await all("appsync_put_resolver", {
        api,
        typeName: "Mutation",
        fieldName: "b",
        dataSource: "none",
      });

      const smaller = { api, schema: "type Query { a: String }" };
      expect(await failing("appsync_update_schema", smaller)).toContain("Mutation.b");
      await all("appsync_delete_resolver", { api, typeName: "Mutation", fieldName: "b" });
      await all("appsync_update_schema", smaller);
    } finally {
      await all("appsync_delete_api", { api });
    }
  });

  it("says whether the bucket, the object or the version is missing", async () => {
    await all("s3_create_bucket", { bucket: name });
    await all("s3_update_bucket", { bucket: name, versioning: { status: "Enabled" } });
    await all("s3_put_object", { bucket: name, key: "a.txt", contentBase64: "aGk=" });
    const read = (args: object) =>
      failing("s3_get_object", { bucket: name, key: "a.txt", ...args });

    expect(await read({ bucket: `${name}-typo` })).toBe(
      `Bucket ${name}-typo not found. Did you mean: ${name}?`,
    );
    expect(await read({ key: "b.txt" })).toBe(`Object b.txt doesn't exist in bucket ${name}.`);
    for (const versionId of ["bad", crypto.randomUUID()])
      expect(await read({ versionId })).toBe(
        `Version ${versionId} of object a.txt not found in bucket ${name}.`,
      );
  });
});
