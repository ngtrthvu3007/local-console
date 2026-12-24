import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  CloudFormationClient,
  CreateStackCommand,
  DeleteStackCommand,
  DescribeStackEventsCommand,
  DescribeStacksCommand,
  GetTemplateCommand,
  GetTemplateSummaryCommand,
  ListStackResourcesCommand,
  TemplateStage,
  UpdateStackCommand,
  type StackResourceSummary,
} from "@aws-sdk/client-cloudformation";
import {
  DeleteQueueCommand,
  GetQueueAttributesCommand,
  GetQueueUrlCommand,
  SendMessageCommand,
  SQSClient,
} from "@aws-sdk/client-sqs";
import {
  CreateBucketCommand,
  DeleteBucketCommand,
  HeadBucketCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { DescribeTableCommand, DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { isNoUpdatesError } from "../../core/src/services/cloudformation/status.ts";
import {
  CONSOLE_URL,
  consoleConfig,
  createTestQueue,
  uniqueName,
  viaConsole,
  waitFor,
} from "./helpers.ts";

const STUB_REASON_MARKER = "was stubbed and nothing was created";
const MISSING_EXPORT = "lc-it-cfn-export-that-does-not-exist";

const okName = uniqueName("cfn");
const failName = uniqueName("cfn-fail");
const bucketName = uniqueName("cfn-bucket");
const queueName = uniqueName("cfn-queue");
const tableName = uniqueName("cfn-table");
const exportName = uniqueName("cfn-export");
const STUB_LOGICAL_ID = "StubbedDatabase";

let cloudformation: CloudFormationClient;
let sqs: SQSClient;
let s3: S3Client;
let dynamodb: DynamoDBClient;

const okTemplate = {
  AWSTemplateFormatVersion: "2010-09-09",
  Description: "lc-it cloudformation",
  Resources: {
    Bucket: { Type: "AWS::S3::Bucket", Properties: { BucketName: bucketName } },
    Queue: { Type: "AWS::SQS::Queue", Properties: { QueueName: queueName } },
    Table: {
      Type: "AWS::DynamoDB::Table",
      Properties: {
        TableName: tableName,
        BillingMode: "PAY_PER_REQUEST",
        AttributeDefinitions: [{ AttributeName: "pk", AttributeType: "S" }],
        KeySchema: [{ AttributeName: "pk", KeyType: "HASH" }],
      },
    },
    // Type Floci doesn't support: the stack still reaches CREATE_COMPLETE but creates nothing
    [STUB_LOGICAL_ID]: {
      Type: "AWS::Glue::Database",
      Properties: { CatalogId: "000000000000", DatabaseInput: { Name: "lc_it_cfn_db" } },
    },
  },
  Outputs: {
    QueueName: { Value: { "Fn::GetAtt": ["Queue", "QueueName"] }, Export: { Name: exportName } },
  },
};

const failTemplate = {
  AWSTemplateFormatVersion: "2010-09-09",
  Resources: {
    Queue: {
      Type: "AWS::SQS::Queue",
      Properties: { QueueName: { "Fn::ImportValue": MISSING_EXPORT } },
    },
  },
};

const describeStack = async (name: string) => {
  const { Stacks } = await cloudformation.send(new DescribeStacksCommand({ StackName: name }));
  return Stacks?.[0];
};

// Floci runs CreateStack synchronously, but wait until nothing is *_IN_PROGRESS to be safe
const settled = (name: string) =>
  waitFor(`stack ${name} to settle`, async () => {
    const stack = await describeStack(name);
    return stack?.StackStatus?.endsWith("_IN_PROGRESS") ? undefined : stack;
  });

const events = async (name: string) =>
  (await cloudformation.send(new DescribeStackEventsCommand({ StackName: name }))).StackEvents ??
  [];

beforeAll(async () => {
  const { region } = await consoleConfig();
  const config = viaConsole(region);
  cloudformation = new CloudFormationClient(config);
  sqs = new SQSClient(config);
  s3 = new S3Client({ ...config, forcePathStyle: true });
  dynamodb = new DynamoDBClient(config);
  await cloudformation.send(
    new CreateStackCommand({ StackName: okName, TemplateBody: JSON.stringify(okTemplate) }),
  );
  await cloudformation.send(
    new CreateStackCommand({ StackName: failName, TemplateBody: JSON.stringify(failTemplate) }),
  );
});

afterAll(async () => {
  for (const name of [okName, failName]) {
    await cloudformation.send(new DeleteStackCommand({ StackName: name })).catch(() => undefined);
  }
});

describe("stack list and header", () => {
  it("lists a deployed stack with status, creation time and outputs", async () => {
    const stack = await settled(okName);
    expect(stack?.StackStatus).toBe("CREATE_COMPLETE");
    expect(stack?.CreationTime).toBeInstanceOf(Date);
    expect(stack?.Outputs?.find((output) => output.OutputKey === "QueueName")).toMatchObject({
      OutputValue: queueName,
      ExportName: exportName,
    });
  });

  it("is in the list of every stack", async () => {
    const { Stacks } = await cloudformation.send(new DescribeStacksCommand({}));
    expect(Stacks?.map((stack) => stack.StackName)).toEqual(
      expect.arrayContaining([okName, failName]),
    );
  });

  it("gives the description only through GetTemplateSummary", async () => {
    const { Description } = await cloudformation.send(
      new GetTemplateSummaryCommand({ StackName: okName }),
    );
    expect(Description).toBe(okTemplate.Description);
  });

  it("answers an unknown stack with a ValidationError that says it does not exist", async () => {
    await expect(describeStack(uniqueName("cfn-missing"))).rejects.toMatchObject({
      name: "ValidationError",
      message: expect.stringContaining("does not exist"),
    });
  });
});

describe("resources", () => {
  let resources: StackResourceSummary[];

  beforeAll(async () => {
    await settled(okName);
    resources =
      (await cloudformation.send(new ListStackResourcesCommand({ StackName: okName })))
        .StackResourceSummaries ?? [];
  });

  it("lists physical IDs that match the service pages (queue by URL, others by name)", () => {
    const physicalId = (type: string) =>
      resources.find((resource) => resource.ResourceType === type)?.PhysicalResourceId;
    expect(physicalId("AWS::S3::Bucket")).toBe(bucketName);
    expect(physicalId("AWS::DynamoDB::Table")).toBe(tableName);
    expect(physicalId("AWS::SQS::Queue")?.endsWith(`/${queueName}`)).toBe(true);
  });

  it("created the resources for real", async () => {
    await s3.send(new HeadBucketCommand({ Bucket: bucketName }));
    await dynamodb.send(new DescribeTableCommand({ TableName: tableName }));
    const { QueueUrl } = await sqs.send(new GetQueueUrlCommand({ QueueName: queueName }));
    expect(QueueUrl).toContain(queueName);
  });

  it("has no reason in the list: the reason comes from the events", async () => {
    const stubbed = resources.find((resource) => resource.LogicalResourceId === STUB_LOGICAL_ID);
    expect(stubbed?.ResourceStatus).toBe("CREATE_COMPLETE");
    expect(stubbed?.ResourceStatusReason).toBeUndefined();
    const reason = (await events(okName)).find(
      (event) => event.LogicalResourceId === STUB_LOGICAL_ID && event.ResourceStatusReason,
    )?.ResourceStatusReason;
    expect(reason).toContain(STUB_REASON_MARKER);
  });
});

describe("events", () => {
  it("returns the newest event first, ending at the stack's own CREATE_COMPLETE", async () => {
    await settled(okName);
    const all = await events(okName);
    expect(all[0]).toMatchObject({ LogicalResourceId: okName, ResourceStatus: "CREATE_COMPLETE" });
  });

  it("explains a failed deploy: a *_FAILED event with a reason, then the rollback", async () => {
    const stack = await settled(failName);
    expect(stack?.StackStatus).toBe("ROLLBACK_COMPLETE");
    const failed = (await events(failName)).find((event) =>
      event.ResourceStatus?.endsWith("_FAILED"),
    );
    expect(failed?.ResourceStatusReason).toBeTruthy();
  });
});

describe("update", () => {
  const updatedTemplate = JSON.stringify({
    ...okTemplate,
    Outputs: { ...okTemplate.Outputs, TableName: { Value: { Ref: "Table" } } },
  });
  const originalTemplate = async () =>
    (
      await cloudformation.send(
        new GetTemplateCommand({ StackName: okName, TemplateStage: TemplateStage.Original }),
      )
    ).TemplateBody;

  it("returns the deployed template exactly as sent", async () => {
    await settled(okName);
    expect(await originalTemplate()).toBe(JSON.stringify(okTemplate));
  });

  it("applies a new template and returns it", async () => {
    await cloudformation.send(
      new UpdateStackCommand({ StackName: okName, TemplateBody: updatedTemplate }),
    );

    const stack = await settled(okName);
    expect(stack?.StackStatus).toBe("UPDATE_COMPLETE");
    expect(stack?.Outputs?.find((output) => output.OutputKey === "TableName")?.OutputValue).toBe(
      tableName,
    );
    expect(await originalTemplate()).toBe(updatedTemplate);
  });

  it("refuses the same template with an error the console reads as no updates", async () => {
    await expect(
      cloudformation.send(
        new UpdateStackCommand({ StackName: okName, TemplateBody: updatedTemplate }),
      ),
    ).rejects.toSatisfy(isNoUpdatesError);
  });
});

describe("delete", () => {
  it("removes the stack and its resources; the stack then reads as not existing", async () => {
    await settled(okName);
    await cloudformation.send(new DeleteStackCommand({ StackName: okName }));
    await waitFor("stack to be gone", async () => {
      try {
        const stack = await describeStack(okName);
        return stack?.StackStatus === "DELETE_COMPLETE" ? true : undefined;
      } catch (error) {
        if ((error as Error).message?.includes("does not exist")) return true;
        throw error;
      }
    });
    await expect(s3.send(new HeadBucketCommand({ Bucket: bucketName }))).rejects.toBeTruthy();
    await expect(sqs.send(new GetQueueUrlCommand({ QueueName: queueName }))).rejects.toBeTruthy();
  });
});

describe("takeover of existing resources, through /mcp", () => {
  const TAKEOVER_ERROR = "already exists outside this stack";
  const CFN_TOOLS_URL = `${CONSOLE_URL}/mcp?services=cloudformation`;
  const PROTOCOL_VERSION = "2025-06-18";
  const existingQueue = uniqueName("cfn-own");
  const existingBucket = uniqueName("cfn-keep");
  const updateStack = uniqueName("cfn-upd");
  const attempts = [uniqueName("cfn-try"), uniqueName("cfn-try")];
  let queueUrl = "";
  let requestId = 0;

  const queueTemplate = (queueNameProperty: unknown, parameters?: object) =>
    JSON.stringify({
      Parameters: parameters,
      Resources: { Q: { Type: "AWS::SQS::Queue", Properties: { QueueName: queueNameProperty } } },
    });

  const deploy = async (stack: string, template: string) => {
    const response = await fetch(CFN_TOOLS_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": PROTOCOL_VERSION,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: ++requestId,
        method: "tools/call",
        params: { name: "cloudformation_deploy_stack", arguments: { stack, template } },
      }),
    });
    const text = await response.text();
    const line = text.split("\n").find((row) => row.startsWith("data: "));
    const { result } = JSON.parse(line ? line.slice("data: ".length) : text);
    return result as { isError?: boolean; content: { text: string }[] };
  };

  const messageCount = async () => {
    const { Attributes } = await sqs.send(
      new GetQueueAttributesCommand({
        QueueUrl: queueUrl,
        AttributeNames: ["ApproximateNumberOfMessages"],
      }),
    );
    return Number(Attributes?.ApproximateNumberOfMessages);
  };

  const expectRefused = async (stack: string, template: string) => {
    const result = await deploy(stack, template);
    expect(result.isError).toBe(true);
    expect(result.content[0]?.text).toContain(TAKEOVER_ERROR);
    expect(await messageCount()).toBe(1);
  };

  beforeAll(async () => {
    queueUrl = (await createTestQueue(sqs, existingQueue)).url;
    await sqs.send(new SendMessageCommand({ QueueUrl: queueUrl, MessageBody: "keep me" }));
    await s3.send(new CreateBucketCommand({ Bucket: existingBucket }));
  });

  afterAll(async () => {
    for (const name of [...attempts, updateStack, existingQueue]) {
      await cloudformation.send(new DeleteStackCommand({ StackName: name })).catch(() => undefined);
    }
    await sqs.send(new DeleteQueueCommand({ QueueUrl: queueUrl })).catch(() => undefined);
    await s3.send(new DeleteBucketCommand({ Bucket: existingBucket })).catch(() => undefined);
  });

  it("refuses a literal name, Ref to a default, Fn::Join and Fn::Sub with the stack name", async () => {
    await expectRefused(attempts[0] ?? "", queueTemplate(existingQueue));
    await expectRefused(
      attempts[0] ?? "",
      queueTemplate({ Ref: "N" }, { N: { Type: "String", Default: existingQueue } }),
    );
    await expectRefused(
      attempts[0] ?? "",
      queueTemplate({ "Fn::Join": ["", [existingQueue.slice(0, 8), existingQueue.slice(8)]] }),
    );
    await expectRefused(existingQueue, queueTemplate({ "Fn::Sub": "${AWS::StackName}" }));
  });

  it("does not block a bucket name up front: Floci rolls the stack back and the bucket stays", async () => {
    const result = await deploy(
      attempts[1] ?? "",
      JSON.stringify({
        Resources: { B: { Type: "AWS::S3::Bucket", Properties: { BucketName: existingBucket } } },
      }),
    );
    expect(result.content[0]?.text).not.toContain(TAKEOVER_ERROR);
    expect(result.isError).toBe(true);
    await expect(s3.send(new HeadBucketCommand({ Bucket: existingBucket }))).resolves.toBeTruthy();
  });

  it("lets free names through for a queue, a topic and a table", async () => {
    const free = uniqueName("cfn-free");
    const stack = uniqueName("cfn-free-stack");
    const result = await deploy(
      stack,
      JSON.stringify({
        Resources: {
          Q: { Type: "AWS::SQS::Queue", Properties: { QueueName: free } },
          T: { Type: "AWS::SNS::Topic", Properties: { TopicName: free } },
          D: {
            Type: "AWS::DynamoDB::Table",
            Properties: {
              TableName: free,
              BillingMode: "PAY_PER_REQUEST",
              AttributeDefinitions: [{ AttributeName: "pk", AttributeType: "S" }],
              KeySchema: [{ AttributeName: "pk", KeyType: "HASH" }],
            },
          },
        },
      }),
    );
    await cloudformation.send(new DeleteStackCommand({ StackName: stack })).catch(() => undefined);
    expect(result.isError).toBeFalsy();
  });

  it("refuses an update that adds a queue with an existing name", async () => {
    const ownName = uniqueName("cfn-own2");
    const own = { Type: "AWS::SQS::Queue", Properties: { QueueName: ownName } };
    const created = await deploy(updateStack, JSON.stringify({ Resources: { Own: own } }));
    expect(created.isError).toBeFalsy();

    const result = await deploy(
      updateStack,
      JSON.stringify({
        Resources: {
          Own: own,
          Taken: { Type: "AWS::SQS::Queue", Properties: { QueueName: existingQueue } },
        },
      }),
    );
    expect(result.isError).toBe(true);
    expect(result.content[0]?.text).toContain(TAKEOVER_ERROR);
    expect(await messageCount()).toBe(1);
  });
});
