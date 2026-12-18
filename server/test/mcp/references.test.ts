import { QueueDoesNotExist } from "@aws-sdk/client-sqs";
import { beforeEach, describe, expect, it } from "vitest";
import {
  checkKmsKey,
  nearNames,
  queueNamed,
  streamNamed,
  toArn,
  topicNamed,
} from "../../src/mcp/references.ts";
import { DYNAMODB_TOOLS } from "../../src/mcp/tools/dynamodb.ts";
import { RDS_TOOLS } from "../../src/mcp/tools/rds.ts";
import { S3_TOOLS } from "../../src/mcp/tools/s3.ts";
import { SECRETSMANAGER_TOOLS } from "../../src/mcp/tools/secretsmanager.ts";
import { SNS_TOOLS } from "../../src/mcp/tools/sns.ts";
import { SQS_TOOLS } from "../../src/mcp/tools/sqs.ts";
import { toolKit } from "./toolKit.ts";

const REGION = "ap-southeast-1";
const ACCOUNT = "000000000000";
const arn = (service: string, resource: string, region = REGION) =>
  `arn:aws:${service}:${region}:${ACCOUNT}:${resource}`;

const QUEUE = {
  name: "orders",
  arn: arn("sqs", "orders"),
  url: `http://localhost.floci.io:4566/${ACCOUNT}/orders`,
};
const FUNCTION_ARN = arn("lambda", "function:fn");
const BUS_ARN = arn("events", "event-bus/orders");

const lookups: string[] = [];
const awsError = (name: string, httpStatusCode: number) =>
  Object.assign(new Error(name), { name, $metadata: { httpStatusCode } });

const services = {
  kms: { keyExists: async (key: string) => key === "alias/app" },
  sqs: {
    listQueues: async () => [{ name: "orders" }, { name: "billing" }],
    getQueue: async (name: string) => {
      lookups.push(name);
      if (name === "down") throw new Error("socket hang up");
      if (name !== QUEUE.name)
        throw new QueueDoesNotExist({ message: "wsdl", $metadata: { httpStatusCode: 400 } });
      return QUEUE;
    },
  },
  sns: {
    getTopic: async (name: string) => {
      if (name !== "news") throw awsError("NotFoundException", 404);
      return { name, arn: arn("sns", "news") };
    },
  },
  kinesis: {
    getStream: async (name: string) =>
      name === "clicks"
        ? { StreamName: "clicks", StreamARN: arn("kinesis", "stream/clicks") }
        : null,
  },
  lambda: {
    getFunction: async (name: string) => {
      if (!["fn", "fn:prod"].includes(name)) throw awsError("ResourceNotFoundException", 404);
      return { Configuration: { FunctionName: "fn", FunctionArn: FUNCTION_ARN } };
    },
  },
  eventbridge: { listBuses: async () => [{ name: "orders", arn: BUS_ARN }] },
  stepfunctions: {
    getStateMachine: async (name: string) => {
      if (name !== "flow") throw awsError("StateMachineDoesNotExist", 400);
      return { arn: arn("states", "stateMachine:flow") };
    },
  },
  ecs: {
    getCluster: async (name: string) =>
      name === "dev" ? { clusterArn: arn("ecs", "cluster/dev") } : null,
  },
} as unknown as Parameters<typeof toArn>[0];

beforeEach(() => {
  lookups.length = 0;
});

describe("queueNamed", () => {
  it.each([
    ["name", "orders"],
    ["ARN", QUEUE.arn],
    ["URL", `http://localhost:4566/${ACCOUNT}/orders`],
  ])("finds a queue by %s", async (_form, ref) => {
    expect(await queueNamed(services, ref)).toBe(QUEUE);
    expect(lookups).toEqual(["orders"]);
  });

  it.each([
    ["the ARN of another region", arn("sqs", "orders", "us-east-1")],
    ["the URL of another account", "https://sqs.us-east-1.amazonaws.com/123456789012/orders"],
    ["an unknown name", "nope"],
  ])("doesn't fall back to a queue of the same name for %s", async (_case, ref) => {
    await expect(queueNamed(services, ref)).rejects.toThrow(`Queue ${ref} not found.`);
  });

  it("doesn't suggest the queue of the same name when the ARN is from another region", async () => {
    const ref = arn("sqs", "orders", "us-east-1");

    await expect(queueNamed(services, ref)).rejects.toThrow(
      new RegExp(`^Queue ${ref} not found\\.$`),
    );
  });

  it("doesn't look up the ARN of another service", async () => {
    const ref = arn("sns", "orders");

    await expect(queueNamed(services, ref)).rejects.toThrow(`Queue ${ref} not found.`);
    expect(lookups).toEqual([]);
  });

  it("keeps an error that isn't about a missing queue", async () => {
    await expect(queueNamed(services, "down")).rejects.toThrow("socket hang up");
  });
});

describe("nearNames", () => {
  it("suggests names that contain the ref, are contained in it, or differ by a typo", () => {
    expect(nearNames("process-orders", ["process-order", "billing"])).toEqual(["process-order"]);
    expect(nearNames("ORD", ["my-orders", "billing"])).toEqual(["my-orders"]);
    expect(nearNames("ordrs", ["orders", "billing"])).toEqual(["orders"]);
  });

  it("puts the closest first and stops at three", () => {
    expect(nearNames("order", ["orders-dlq", "orders", "order-x", "ordered", "order-y-z"])).toEqual(
      ["orders", "order-x", "ordered"],
    );
  });

  it("suggests nothing for an empty list or no match", () => {
    expect(nearNames("orders", [])).toEqual([]);
    expect(nearNames("zzzzzz", ["billing"])).toEqual([]);
  });
});

describe("a missing resource", () => {
  it("suggests the names that are close", async () => {
    await expect(queueNamed(services, "orders-q")).rejects.toThrow(
      "Queue orders-q not found. Did you mean: orders?",
    );
  });

  it("says nothing more when no name is close", async () => {
    await expect(queueNamed(services, "nope")).rejects.toThrow(/^Queue nope not found\.$/);
    await expect(topicNamed(services, "nope")).rejects.toThrow(/^Topic nope not found\.$/);
  });

  it("suggests nothing for an ARN, whose region may not be this one", async () => {
    const ref = arn("sqs", "orders-q", "eu-west-1");
    await expect(queueNamed(services, ref)).rejects.toThrow(
      new RegExp(`^Queue ${ref} not found\\.$`),
    );
  });

  it("says nothing more when the list fails", async () => {
    const failingList = {
      sqs: {
        ...services.sqs,
        listQueues: async () => {
          throw new Error("list down");
        },
      },
    } as unknown as Parameters<typeof queueNamed>[0];

    await expect(queueNamed(failingList, "orders-q")).rejects.toThrow(
      /^Queue orders-q not found\.$/,
    );
  });
});

describe("topicNamed and streamNamed", () => {
  it("take a name or an ARN", async () => {
    for (const ref of ["news", arn("sns", "news")])
      expect(await topicNamed(services, ref)).toMatchObject({ name: "news" });
    for (const ref of ["clicks", arn("kinesis", "stream/clicks")])
      expect(await streamNamed(services, ref)).toMatchObject({ StreamName: "clicks" });
  });

  it("say which one is missing", async () => {
    await expect(topicNamed(services, "nope")).rejects.toThrow("Topic nope not found.");
    await expect(streamNamed(services, "nope")).rejects.toThrow("Stream nope not found.");
  });
});

describe("toArn", () => {
  it.each([
    ["sqs", "orders", QUEUE.arn],
    ["sns", "news", arn("sns", "news")],
    ["lambda", "fn", FUNCTION_ARN],
    ["eventbus", "orders", BUS_ARN],
    ["stepfunctions", "flow", arn("states", "stateMachine:flow")],
    ["ecs", "dev", arn("ecs", "cluster/dev")],
  ] as const)("turns a %s name into its ARN and accepts that ARN", async (kind, name, expected) => {
    expect(await toArn(services, kind, name)).toBe(expected);
    expect(await toArn(services, kind, expected)).toBe(expected);
  });

  it("keeps the alias of a function ARN", async () => {
    expect(await toArn(services, "lambda", `${FUNCTION_ARN}:prod`)).toBe(`${FUNCTION_ARN}:prod`);
    await expect(toArn(services, "lambda", `${FUNCTION_ARN}:typo`)).rejects.toThrow(
      `Function ${FUNCTION_ARN}:typo not found.`,
    );
  });

  it.each([
    ["sqs", "Queue", arn("sns", "orders")],
    ["sqs", "Queue", arn("sqs", "nope")],
    ["lambda", "Function", "nope"],
    ["eventbus", "Event bus", "nope"],
    ["stepfunctions", "State machine", "nope"],
    ["ecs", "Cluster", "nope"],
  ] as const)("refuses a %s target that isn't there: %s %s", async (kind, label, ref) => {
    await expect(toArn(services, kind, ref)).rejects.toThrow(`${label} ${ref} not found.`);
  });
});

describe("checkKmsKey", () => {
  it.each([undefined, "", "alias/app", "alias/aws/sqs", arn("kms", "alias/aws/sqs")])(
    "accepts %s",
    async (ref) => {
      await expect(checkKmsKey(services, ref)).resolves.toBeUndefined();
    },
  );

  it("refuses a key that isn't there", async () => {
    await expect(checkKmsKey(services, "alias/typo")).rejects.toThrow(
      "KMS key alias/typo not found.",
    );
  });

  it.each([
    [SQS_TOOLS, "sqs_create_queue", { queue: "q", encryption: "sse-kms" }],
    [SNS_TOOLS, "sns_create_topic", { topic: "t", encrypted: true }],
    [S3_TOOLS, "s3_create_bucket", { bucket: "invoices", encryption: "sse-kms" }],
    [
      S3_TOOLS,
      "s3_put_object",
      { bucket: "invoices", key: "a", contentBase64: "QQ==", encryption: "sse-kms" },
    ],
    [SECRETSMANAGER_TOOLS, "secretsmanager_create_secret", { secret: "s", plaintext: "x" }],
    [
      DYNAMODB_TOOLS,
      "dynamodb_create_table",
      { table: "orders", partitionKey: { name: "id", type: "S" }, encryption: "customer" },
    ],
    [
      RDS_TOOLS,
      "rds_create_database",
      { database: "db", engine: "postgres", credentials: "secretsManager", storageEncrypted: true },
    ],
  ] as const)("runs before anything is created: %#. %s", async (group, name, input) => {
    const result = await toolKit(group).run(
      name,
      { ...input, kmsKeyId: "alias/typo" },
      {
        ...services,
        sqs: {},
        sns: {},
        s3: {},
        secretsmanager: {},
        dynamodb: {},
        rds: {},
      },
    );

    expect(result.content[0].text).toBe("KMS key alias/typo not found.");
  });
});
