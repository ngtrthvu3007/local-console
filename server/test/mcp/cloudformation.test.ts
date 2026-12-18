import { QueueDoesNotExist } from "@aws-sdk/client-sqs";
import { describe, expect, it } from "vitest";
import {
  DELETE_FAILED_HINT,
  NO_CHANGES_NOTICE,
  STARTER_TEMPLATE,
} from "@localconsole/core/cloudformation";
import { DEFAULT_GROUPS, MCP_MAX_TEXT_CHARS } from "../../src/mcp/constants.ts";
import { CLOUDFORMATION_TOOLS } from "../../src/mcp/tools/cloudformation.ts";
import { toolKit } from "./toolKit.ts";

const { tool, namesWith, messagesOf, run: kitRun } = toolKit(CLOUDFORMATION_TOOLS);

const STACK = "app";
const QUEUE_URL = "http://localhost.floci.io:4566/000000000000/orders";
const MISSING = Object.assign(new Error(`Stack with id ${STACK} does not exist`), {
  name: "ValidationError",
});
const STUB_REASON =
  "Resource type AWS::AmazonMQ::Broker is not supported by Floci. It was stubbed and nothing was created for it.";
const NO_UPDATES = Object.assign(new Error("No updates are to be performed."), {
  name: "ValidationError",
});

const run = (name: string, input: unknown, cloudformation: object) =>
  kitRun(name, input, { cloudformation });

const resources = [
  {
    LogicalResourceId: "Orders",
    ResourceType: "AWS::SQS::Queue",
    PhysicalResourceId: QUEUE_URL,
    ResourceStatus: "CREATE_COMPLETE",
  },
  {
    LogicalResourceId: "Broker",
    ResourceType: "AWS::AmazonMQ::Broker",
    PhysicalResourceId: "b-1",
    ResourceStatus: "CREATE_COMPLETE",
  },
];
const events = [
  {
    LogicalResourceId: "Broker",
    ResourceStatus: "CREATE_COMPLETE",
    ResourceStatusReason: STUB_REASON,
  },
  {
    LogicalResourceId: "Fn",
    ResourceStatus: "CREATE_FAILED",
    ResourceStatusReason: "connect ECONNREFUSED 10.0.0.1:443",
  },
];

describe("CloudFormation tools", () => {
  it("has the 3 tools of the spec, off by default", () => {
    expect(CLOUDFORMATION_TOOLS.tools.map((item) => item.name)).toEqual([
      "cloudformation_read_stack",
      "cloudformation_deploy_stack",
      "cloudformation_delete_stack",
    ]);
    expect(DEFAULT_GROUPS).not.toContain(CLOUDFORMATION_TOOLS.id);
    expect(namesWith("readOnlyHint")).toEqual(["cloudformation_read_stack"]);
    expect(namesWith("destructiveHint")).toEqual([
      "cloudformation_deploy_stack",
      "cloudformation_delete_stack",
    ]);
  });

  it("needs a stack or a physicalId by method", () => {
    expect(messagesOf("cloudformation_read_stack", { method: "events" })).toEqual([
      'Enter stack for method "events".',
    ]);
    expect(messagesOf("cloudformation_read_stack", { method: "owner" })).toEqual([
      'Enter physicalId for method "owner".',
    ]);
    expect(messagesOf("cloudformation_read_stack", { method: "list" })).toBeUndefined();
  });

  it("gets a stack with outputs and the resources Floci stubbed", async () => {
    const result = await run(
      "cloudformation_read_stack",
      { method: "get", stack: STACK },
      {
        listResources: async () => resources,
        listEvents: async () => events,
        getStack: async () => ({
          StackStatus: "CREATE_COMPLETE",
          Outputs: [{ OutputKey: "Url", OutputValue: QUEUE_URL }],
        }),
        getStackDescription: async () => "Orders app",
      },
    );

    expect(result.structuredContent).toMatchObject({
      name: STACK,
      status: "CREATE_COMPLETE",
      description: "Orders app",
      outputs: [{ key: "Url", value: QUEUE_URL }],
      stubbed: [{ logicalId: "Broker", type: "AWS::AmazonMQ::Broker" }],
      consoleUrl: "/cloudformation/stacks/app",
    });
    expect(result.structuredContent?.deleteFailures).toBeUndefined();
  });

  it("adds why each resource failed to delete", async () => {
    const result = await run(
      "cloudformation_read_stack",
      { method: "get", stack: STACK },
      {
        listResources: async () => [{ ...resources[0], ResourceStatus: "DELETE_FAILED" }],
        listEvents: async () => [{ LogicalResourceId: "Orders", ResourceStatusReason: "gone" }],
        getStack: async () => ({ StackStatus: "DELETE_FAILED" }),
        getStackDescription: async () => "",
      },
    );

    expect(result.structuredContent).toMatchObject({
      deleteFailures: [{ logicalId: "Orders", physicalId: QUEUE_URL, reason: "gone" }],
      hint: DELETE_FAILED_HINT,
    });
  });

  it("keeps failed events and points at TLS when a custom resource can't connect", async () => {
    const result = await run(
      "cloudformation_read_stack",
      { method: "events", stack: STACK, failuresOnly: true },
      { listEvents: async () => events },
    );

    expect(result.structuredContent?.items).toHaveLength(1);
    expect(result.structuredContent?.items[0]).toMatchObject({ logicalId: "Fn" });
    expect(result.structuredContent?.items[0].hint).toContain("FLOCI_TLS_ENABLED=true");
  });

  it("finds the stack of a queue by name", async () => {
    const result = await run(
      "cloudformation_read_stack",
      { method: "owner", physicalId: "orders" },
      {
        listStacksWithResources: async () => [
          {
            name: STACK,
            resources: [{ type: "AWS::SQS::Queue", physicalId: QUEUE_URL, logicalId: "Orders" }],
          },
        ],
      },
    );

    expect(result.structuredContent?.items).toEqual([
      {
        stack: STACK,
        logicalId: "Orders",
        type: "AWS::SQS::Queue",
        consoleUrl: "/cloudformation/stacks/app",
      },
    ]);
  });

  it("refuses a template too large for MCP, before calling CloudFormation", async () => {
    let called = false;
    const result = await run(
      "cloudformation_deploy_stack",
      { stack: STACK, template: "x".repeat(MCP_MAX_TEXT_CHARS + 1) },
      {
        getStack: async () => {
          called = true;
          return {};
        },
      },
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Template is too large for MCP");
    expect(called).toBe(false);
  });

  it("creates a new stack from the starter template", async () => {
    const deployed: unknown[] = [];
    let created = false;
    const result = await run(
      "cloudformation_deploy_stack",
      { stack: STACK },
      {
        getStack: async () => {
          if (!created) throw MISSING;
          return {};
        },
        deployStack: async (values: unknown, editing: boolean) => {
          deployed.push({ values, editing });
          created = true;
        },
        waitForStack: async () => ({ StackStatus: "CREATE_COMPLETE" }),
      },
    );

    expect(deployed).toEqual([
      { values: { name: STACK, template: STARTER_TEMPLATE }, editing: false },
    ]);
    expect(result.structuredContent).toMatchObject({
      created: true,
      changed: true,
      status: "CREATE_COMPLETE",
    });
  });

  it("needs a template to update and respects the edit lock", async () => {
    const existing = {
      getStack: async () => ({ StackStatus: "CREATE_COMPLETE" }),
      editLock: async () => "Deploy this CDK stack with cdk deploy.",
    };

    const noTemplate = await run("cloudformation_deploy_stack", { stack: STACK }, existing);
    expect(noTemplate.content[0].text).toContain("Send template to update stack app");

    const locked = await run(
      "cloudformation_deploy_stack",
      { stack: STACK, template: STARTER_TEMPLATE },
      existing,
    );
    expect(locked.content[0].text).toBe("Deploy this CDK stack with cdk deploy.");
  });

  it("reports an update with no changes without an error", async () => {
    const result = await run(
      "cloudformation_deploy_stack",
      { stack: STACK, template: STARTER_TEMPLATE },
      {
        getStack: async () => ({ StackStatus: "CREATE_COMPLETE" }),
        editLock: async () => undefined,
        listResources: async () => [],
        listEvents: async () => [],
        waitForStack: async () => ({ StackStatus: "CREATE_COMPLETE" }),
        deployStack: async () => {
          throw NO_UPDATES;
        },
      },
    );

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({
      created: false,
      changed: false,
      notice: NO_CHANGES_NOTICE,
    });
  });

  it("passes on why an update left a resource behind", async () => {
    const result = await run(
      "cloudformation_deploy_stack",
      { stack: STACK, template: STARTER_TEMPLATE },
      {
        getStack: async () => ({ StackStatus: "CREATE_COMPLETE" }),
        editLock: async () => undefined,
        listResources: async () => [],
        listEvents: async () => [],
        deployStack: async () => undefined,
        waitForStack: async () => ({
          StackStatus: "UPDATE_COMPLETE",
          StackStatusReason: "Bucket could not be deleted",
        }),
      },
    );
    expect(result.structuredContent).toMatchObject({ warning: "Bucket could not be deleted" });
  });

  const failedEvent = (EventId: string, LogicalResourceId: string, reason: string) => ({
    EventId,
    LogicalResourceId,
    ResourceType: "AWS::IAM::Policy",
    ResourceStatus: "CREATE_FAILED",
    ResourceStatusReason: reason,
  });

  it("is an error naming the broken resources when a new stack rolls back", async () => {
    const result = await run(
      "cloudformation_deploy_stack",
      { stack: STACK, template: STARTER_TEMPLATE },
      {
        getStack: async () => {
          throw MISSING;
        },
        deployStack: async () => undefined,
        waitForStack: async () => ({ StackStatus: "ROLLBACK_COMPLETE" }),
        listEvents: async () => [failedEvent("1", "R", "missing PolicyName")],
      },
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(
      "Stack app ended ROLLBACK_COMPLETE. Delete it before deploying again.\nR (AWS::IAM::Policy): missing PolicyName",
    );
  });

  it("reports only the failures of this update", async () => {
    let updated = false;
    const result = await run(
      "cloudformation_deploy_stack",
      { stack: STACK, template: STARTER_TEMPLATE },
      {
        getStack: async () => ({ StackStatus: "CREATE_COMPLETE" }),
        editLock: async () => undefined,
        listResources: async () => [],
        deployStack: async () => {
          updated = true;
        },
        waitForStack: async () => ({ StackStatus: "UPDATE_ROLLBACK_COMPLETE" }),
        listEvents: async () => [
          ...(updated ? [failedEvent("2", "New", "new reason")] : []),
          failedEvent("1", "Old", "old reason"),
        ],
      },
    );

    expect(result.content[0].text).toBe(
      "Stack app ended UPDATE_ROLLBACK_COMPLETE.\nNew (AWS::IAM::Policy): new reason",
    );
  });

  it("says a stack isn't there instead of deleting it", async () => {
    const result = await run(
      "cloudformation_delete_stack",
      { stack: "nope" },
      {
        getStack: async () => {
          throw MISSING;
        },
      },
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe("Stack nope not found.");
  });

  it("lists the resources Floci couldn't delete", async () => {
    const result = await run(
      "cloudformation_delete_stack",
      { stack: STACK },
      {
        getStack: async () => ({}),
        deleteStack: async () => {
          throw new Error("DELETE_FAILED");
        },
        listResources: async () => [{ ...resources[0], ResourceStatus: "DELETE_FAILED" }],
        listEvents: async () => [{ LogicalResourceId: "Orders", ResourceStatusReason: "gone" }],
      },
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(`${DELETE_FAILED_HINT}\nOrders (AWS::SQS::Queue): gone`);
  });

  it("says when the template is CDK or SAM friendly", () => {
    expect(tool("cloudformation_deploy_stack").description).toContain("cdk deploy");
    expect(tool("cloudformation_deploy_stack").description).toContain("YAML or JSON");
  });
});

describe("a template that names what already exists", () => {
  const missing = async () => {
    throw Object.assign(new Error("missing"), { name: "ResourceNotFoundException" });
  };
  const existing = (name: string) => ({
    sqs: {
      getQueue: async (queue: string) =>
        queue === name
          ? { name, arn: `arn:aws:sqs:us-east-1:0:${name}` }
          : Promise.reject(new QueueDoesNotExist({ message: "missing", $metadata: {} })),
    },
    dynamodb: { getTable: async (table: string) => (table === name ? {} : missing()) },
    sns: { getTopic: missing },
    lambda: { getFunction: missing },
  });
  const deploy = async (template: string, name: string, stack: object = {}) => {
    const deployed: unknown[] = [];
    const result = await kitRun(
      "cloudformation_deploy_stack",
      { stack: STACK, template },
      {
        ...existing(name),
        cloudformation: {
          getStack: async () => {
            throw MISSING;
          },
          deployStack: async (...args: unknown[]) => void deployed.push(args),
          waitForStack: async () => ({ StackStatus: "CREATE_COMPLETE" }),
          ...stack,
        },
      },
    );
    return { text: result.content[0].text, deployed };
  };

  const YAML = `Resources:
  Orders:
    Type: AWS::SQS::Queue
    Properties:
      VisibilityTimeout: 30
      QueueName: orders
`;
  const JSON_TEMPLATE = JSON.stringify({
    Resources: {
      Carts: { Type: "AWS::DynamoDB::Table", Properties: { TableName: "carts" } },
    },
  });

  it.each([
    ["YAML", YAML, "orders", "AWS::SQS::Queue orders"],
    ["JSON", JSON_TEMPLATE, "carts", "AWS::DynamoDB::Table carts"],
  ])("is refused before Floci can take it over: %s", async (_format, template, name, what) => {
    const { text, deployed } = await deploy(template, name);

    expect(text).toContain(`${what} already exists outside this stack.`);
    expect(deployed).toEqual([]);
  });

  it("is refused when the name comes from a parameter default", async () => {
    const template = `Parameters:
  N:
    Type: String
    Default: orders
Resources:
  Orders:
    Type: AWS::SQS::Queue
    Properties:
      QueueName: !Ref N
`;
    const { text, deployed } = await deploy(template, "orders");

    expect(text).toContain("already exists outside this stack");
    expect(deployed).toEqual([]);
  });

  it("deploys when the name is free, or belongs to the stack", async () => {
    expect((await deploy(YAML, "other")).deployed).toHaveLength(1);

    const own = await deploy(YAML, "orders", {
      getStack: async () => ({ StackStatus: "CREATE_COMPLETE" }),
      editLock: async () => undefined,
      listEvents: async () => [],
      listResources: async () => [
        {
          ResourceType: "AWS::SQS::Queue",
          PhysicalResourceId: "http://localhost:4566/000000000000/orders",
        },
      ],
    });
    expect(own.deployed).toHaveLength(1);
  });

  it("doesn't mistake a reference in another resource for a table of the stack", async () => {
    const source = `Resources:
  Source:
    Type: AWS::AppSync::DataSource
    Properties:
      DynamoDBConfig:
        TableName: carts
`;
    expect((await deploy(source, "carts")).deployed).toHaveLength(1);
  });
});
