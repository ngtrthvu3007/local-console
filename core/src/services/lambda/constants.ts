import type { Runtime } from "@aws-sdk/client-lambda";
import { FLOCI_ACCOUNT_ID, KIBIBYTE, LIST_SEPARATOR, MEBIBYTE } from "#shared/constants.ts";
import { formatBytes } from "#shared/utils/format.ts";
import { utf8ToBase64 } from "#shared/utils/encoding.ts";

// Only runtimes editable inline, newest first. Functions on other runtimes (deployed by other tools)
// can still be viewed, tested and configured
export const RUNTIMES = [
  "nodejs24.x",
  "nodejs22.x",
  "python3.14",
  "python3.13",
  "python3.12",
  "python3.11",
] as const satisfies readonly Runtime[];

export const DEFAULT_RUNTIME: (typeof RUNTIMES)[number] = "nodejs22.x";
export const RUNTIME_OPTIONS = RUNTIMES.map((runtime) => ({ value: runtime, label: runtime }));

export const FUNCTION_NAME_MAX_LENGTH = 64;
export const FUNCTION_NAME_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const DESCRIPTION_MAX_LENGTH = 256;
export const MEMORY_LIMITS_MB = { min: 128, max: 10240, default: 128 } as const;
export const TIMEOUT_LIMITS_SECONDS = { min: 1, max: 900, default: 3 } as const;
export const MEGABYTE_UNIT = "MB";
export const PACKAGE_TYPE_ZIP = "Zip";
export const INLINE_EDIT_MAX_BYTES = 3 * MEBIBYTE;
export const INLINE_EDIT_UNAVAILABLE = `Only Node.js and Python functions packaged as .zip, up to ${formatBytes(INLINE_EDIT_MAX_BYTES)}, can be edited here. Deploy this function with your project's tools.`;

// Floci requires a Role but doesn't check that it exists
export const DEFAULT_ROLE_ARN = `arn:aws:iam::${FLOCI_ACCOUNT_ID}:role/lambda-role`;

export const LOG_GROUP_PREFIX = "/aws/lambda/";

export const ENVIRONMENT_KEY_PATTERN = /^[a-zA-Z][a-zA-Z0-9_]*$/;
export const ENVIRONMENT_MAX_BYTES = 4 * KIBIBYTE;

// Lambda sets these itself; real AWS rejects a function that declares them (Floci doesn't)
export const RESERVED_ENVIRONMENT_KEYS = [
  "_HANDLER",
  "_X_AMZN_TRACE_ID",
  "AWS_ACCESS_KEY",
  "AWS_ACCESS_KEY_ID",
  "AWS_DEFAULT_REGION",
  "AWS_EXECUTION_ENV",
  "AWS_LAMBDA_FUNCTION_MEMORY_SIZE",
  "AWS_LAMBDA_FUNCTION_NAME",
  "AWS_LAMBDA_FUNCTION_VERSION",
  "AWS_LAMBDA_INITIALIZATION_TYPE",
  "AWS_LAMBDA_LOG_GROUP_NAME",
  "AWS_LAMBDA_LOG_STREAM_NAME",
  "AWS_LAMBDA_RUNTIME_API",
  "AWS_REGION",
  "AWS_SECRET_ACCESS_KEY",
  "AWS_SESSION_TOKEN",
  "LAMBDA_RUNTIME_DIR",
  "LAMBDA_TASK_ROOT",
];

export const INVOCATION_TYPES = { sync: "RequestResponse", async: "Event" } as const;
export type InvocationType = (typeof INVOCATION_TYPES)[keyof typeof INVOCATION_TYPES];

export const TRIGGER_SOURCES = {
  s3: "S3",
  sqs: "SQS",
  dynamodb: "DynamoDB",
  kinesis: "Kinesis",
} as const;
export type TriggerSource = keyof typeof TRIGGER_SOURCES;

const DISPLAY_ONLY_SOURCES = {
  sns: "SNS",
  eventbridge: "EventBridge",
  scheduler: "Scheduler",
  cognito: "Cognito",
  apigateway: "API Gateway",
  secretsmanager: "Secrets Manager",
  stepfunctions: "Step Functions",
} as const;

export const SOURCE_LABELS = { ...TRIGGER_SOURCES, ...DISPLAY_ONLY_SOURCES };
export type TriggerRowSource = keyof typeof SOURCE_LABELS;

export const VIEW_ONLY_SOURCES: readonly TriggerRowSource[] = [
  "eventbridge",
  "scheduler",
  "cognito",
  "apigateway",
  "secretsmanager",
  "stepfunctions",
];

export const KINESIS_ARN_PATTERN = /^arn:aws:kinesis:/;
export const S3_TRIGGER_EVENTS = ["s3:ObjectCreated:*", "s3:ObjectRemoved:*"] as const;
export const SQS_BATCH_SIZE = { min: 1, max: 10, default: 10 } as const;
// One trigger per source (queue / stream) + function pair: AWS rejects a second one, Floci accepts it
export const ALREADY_TRIGGERED = "Already has a trigger for this source";
export const STREAM_OFF = "Stream is off";
export const EDITABLE_SOURCES: readonly TriggerRowSource[] = ["sqs", "dynamodb", "kinesis"];
export const NOT_EDITABLE_MESSAGE = "Only queue and stream triggers can be edited.";
export const DYNAMODB_ARN_PATTERN = /^arn:aws:dynamodb:/;
export const STREAM_BATCH_SIZE = { min: 1, max: 10000, default: 100 } as const;
export const DEFAULT_BATCH_SIZES: Partial<Record<TriggerSource, number>> = {
  sqs: SQS_BATCH_SIZE.default,
  dynamodb: STREAM_BATCH_SIZE.default,
  kinesis: STREAM_BATCH_SIZE.default,
};
export const STARTING_POSITIONS = { LATEST: "Latest", TRIM_HORIZON: "Trim horizon" } as const;
export type StartingPosition = keyof typeof STARTING_POSITIONS;
export const DEFAULT_STARTING_POSITION: StartingPosition = "LATEST";

export const STARTING_POSITION_OPTIONS = Object.entries(STARTING_POSITIONS).map(
  ([value, label]) => ({
    value,
    label,
  }),
);

export const EVENT_SOURCE_STATES = { enabled: "Enabled", disabled: "Disabled" } as const;

const EXAMPLE_BUCKET = "example-bucket";
const EXAMPLE_QUEUE = "my-queue";
const EXAMPLE_TABLE = "ExampleTable";
const EXAMPLE_TOPIC = "ExampleTopic";
const EXAMPLE_STREAM = "example-stream";
const EXAMPLE_RULE = "example-rule";
const EXAMPLE_TIME = "1970-01-01T00:00:00Z";
const EXAMPLE_EPOCH_SECONDS = 1428537600;

export const eventTemplates = (region: string) => ({
  "Hello world": { key1: "value1", key2: "value2", key3: "value3" },
  "S3 Put": {
    Records: [
      {
        eventVersion: "2.1",
        eventSource: "aws:s3",
        awsRegion: region,
        eventTime: "1970-01-01T00:00:00.000Z",
        eventName: "ObjectCreated:Put",
        s3: {
          s3SchemaVersion: "1.0",
          configurationId: "testConfigRule",
          bucket: { name: EXAMPLE_BUCKET, arn: `arn:aws:s3:::${EXAMPLE_BUCKET}` },
          object: { key: "test/key", size: 1024, eTag: "0123456789abcdef0123456789abcdef" },
        },
      },
    ],
  },
  "SQS message": {
    Records: [
      {
        messageId: "19dd0b57-b21e-4ac1-bd88-01bbb068cb78",
        receiptHandle: "MessageReceiptHandle",
        body: "Hello from SQS!",
        attributes: {
          ApproximateReceiveCount: "1",
          SentTimestamp: "1523232000000",
          SenderId: "123456789012",
          ApproximateFirstReceiveTimestamp: "1523232000001",
        },
        messageAttributes: {},
        md5OfBody: "7b270e59b47ff90a553787216d55d91d",
        eventSource: "aws:sqs",
        eventSourceARN: `arn:aws:sqs:${region}:${FLOCI_ACCOUNT_ID}:${EXAMPLE_QUEUE}`,
        awsRegion: region,
      },
    ],
  },
  "API Gateway REST (v1)": {
    resource: "/{proxy+}",
    path: "/hello/world",
    httpMethod: "POST",
    headers: { "Content-Type": "application/json", Accept: "*/*" },
    queryStringParameters: { foo: "bar" },
    pathParameters: { proxy: "hello/world" },
    requestContext: {
      accountId: FLOCI_ACCOUNT_ID,
      resourcePath: "/{proxy+}",
      httpMethod: "POST",
      stage: "dev",
    },
    body: '{"test":"body"}',
    isBase64Encoded: false,
  },
  "API Gateway HTTP API (v2)": {
    version: "2.0",
    routeKey: "POST /hello/{name}",
    rawPath: "/hello/world",
    rawQueryString: "foo=bar",
    headers: { "content-type": "application/json", accept: "*/*" },
    queryStringParameters: { foo: "bar" },
    pathParameters: { name: "world" },
    requestContext: {
      accountId: FLOCI_ACCOUNT_ID,
      apiId: "api-id",
      domainName: `id.execute-api.${region}.amazonaws.com`,
      http: {
        method: "POST",
        path: "/hello/world",
        protocol: "HTTP/1.1",
        sourceIp: "192.0.2.1",
        userAgent: "agent",
      },
      requestId: "id",
      routeKey: "POST /hello/{name}",
      stage: "$default",
      time: "01/Jan/1970:00:00:00 +0000",
      timeEpoch: 0,
    },
    body: '{"test":"body"}',
    isBase64Encoded: false,
  },
  "DynamoDB Stream": {
    Records: [
      {
        eventID: "1",
        eventVersion: "1.1",
        eventName: "INSERT",
        eventSource: "aws:dynamodb",
        awsRegion: region,
        dynamodb: {
          ApproximateCreationDateTime: EXAMPLE_EPOCH_SECONDS,
          Keys: { Id: { N: "101" } },
          NewImage: { Message: { S: "New item!" }, Id: { N: "101" } },
          SequenceNumber: "111",
          SizeBytes: 26,
          StreamViewType: "NEW_AND_OLD_IMAGES",
        },
        eventSourceARN: `arn:aws:dynamodb:${region}:${FLOCI_ACCOUNT_ID}:table/${EXAMPLE_TABLE}/stream/${EXAMPLE_TIME}`,
      },
    ],
  },
  SNS: {
    Records: [
      {
        EventSource: "aws:sns",
        EventVersion: "1.0",
        EventSubscriptionArn: `arn:aws:sns:${region}:${FLOCI_ACCOUNT_ID}:${EXAMPLE_TOPIC}:2bcfbf39-05c3-41de-beaa-fcfcc21c8f55`,
        Sns: {
          Type: "Notification",
          MessageId: "95df01b4-ee98-5cb9-9903-4c221d41eb5e",
          TopicArn: `arn:aws:sns:${region}:${FLOCI_ACCOUNT_ID}:${EXAMPLE_TOPIC}`,
          Subject: "example subject",
          Message: "example message",
          Timestamp: EXAMPLE_TIME,
          MessageAttributes: {
            Test: { Type: "String", Value: "TestString" },
          },
        },
      },
    ],
  },
  "EventBridge (scheduled)": {
    version: "0",
    id: "53dc4d37-cffa-4f76-80c9-8b7d4a4d2eaa",
    "detail-type": "Scheduled Event",
    source: "aws.events",
    account: FLOCI_ACCOUNT_ID,
    time: EXAMPLE_TIME,
    region,
    resources: [`arn:aws:events:${region}:${FLOCI_ACCOUNT_ID}:rule/${EXAMPLE_RULE}`],
    detail: {},
  },
  Kinesis: {
    Records: [
      {
        kinesis: {
          kinesisSchemaVersion: "1.0",
          partitionKey: "1",
          sequenceNumber: "49590338271490256608559692538361571095921575989136588898",
          data: utf8ToBase64(JSON.stringify({ message: "Hello from Kinesis!" })),
          approximateArrivalTimestamp: EXAMPLE_EPOCH_SECONDS,
        },
        eventSource: "aws:kinesis",
        eventVersion: "1.0",
        eventID: "shardId-000000000006:49590338271490256608559692538361571095921575989136588898",
        eventName: "aws:kinesis:record",
        invokeIdentityArn: `arn:aws:iam::${FLOCI_ACCOUNT_ID}:role/lambda-role`,
        awsRegion: region,
        eventSourceARN: `arn:aws:kinesis:${region}:${FLOCI_ACCOUNT_ID}:stream/${EXAMPLE_STREAM}`,
      },
    ],
  },
});

export type EventTemplateName = keyof ReturnType<typeof eventTemplates>;
export const DEFAULT_EVENT_TEMPLATE: EventTemplateName = "Hello world";

export const FILTER_PATTERN_LIMIT = 5;
// -1 = retry forever
export const STREAM_RETRY_ATTEMPTS = { min: -1, max: 10000, default: -1 } as const;
// -1 = keep records forever; otherwise 60 seconds to 7 days
export const STREAM_RECORD_AGE_SECONDS = { forever: -1, min: 60, max: 604800 } as const;
export const REPORT_BATCH_FAILURES = "ReportBatchItemFailures";

export const ASYNC_RETRY_ATTEMPTS = { min: 0, max: 2, default: 2 } as const;
export const ASYNC_EVENT_AGE_SECONDS = { min: 60, max: 21600, default: 21600 } as const;

export const DESTINATION_KINDS = {
  none: "None",
  sqs: "SQS queue",
  sns: "SNS topic",
  lambda: "Lambda function",
  eventbus: "Event bus",
} as const;

export type DestinationKind = keyof typeof DESTINATION_KINDS;

// Streams only send failed records to a queue or topic
export const ON_FAILURE_KIND_IDS = [
  "none",
  "sqs",
  "sns",
] as const satisfies readonly DestinationKind[];

export type OnFailureKind = (typeof ON_FAILURE_KIND_IDS)[number];

export const LAMBDA_KEY_SERVICE = "lambda";

export const INVOKE_FUNCTION_ACTION = "lambda:InvokeFunction";
export const RESOURCE_CONFLICT_ERROR = "ResourceConflictException";
export const functionExistsMessage = (name: string) => `A function named ${name} already exists.`;

export const DELETE_WARNINGS = {
  triggersKept:
    "The triggers stay and point at a deleted function. They run again if a function with the same name is created.",
  cognito: (uses: readonly { poolName: string; label: string; fn: string }[]) =>
    `Cognito user pools call ${uses
      .map(({ poolName, label, fn }) => `${fn} as ${poolName}'s ${label} trigger`)
      .join(
        LIST_SEPARATOR,
      )}. Sign-ups and sign-ins in those pools fail until their triggers are changed (post confirmation and custom message triggers are skipped).`,
  rotation: (uses: readonly { secret: string; fn: string }[]) =>
    `Secrets Manager rotates ${uses
      .map(({ secret, fn }) => `${secret} with ${fn}`)
      .join(LIST_SEPARATOR)}. Their next rotation fails until the rotation function is changed.`,
};
