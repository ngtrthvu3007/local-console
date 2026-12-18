import { describe, expect, it } from "vitest";
import { QueueDoesNotExist } from "@aws-sdk/client-sqs";
import { NotFoundException } from "@aws-sdk/client-sns";
import {
  readOwnResources,
  refuseTakeover,
  unreadResourcesMessage,
} from "#services/cloudformation/takeover.ts";

const context = { stackName: "app", region: "ap-southeast-1" };
const queueTemplate = (queueName: string, extra = "") =>
  `${extra}Resources:\n  Q:\n    Type: AWS::SQS::Queue\n    Properties:\n      QueueName: ${queueName}\n`;

const existing = (...names: string[]) => {
  const lookup = async (name: string) => {
    if (!names.includes(name))
      throw Object.assign(new Error("missing"), { name: "ResourceNotFoundException" });
    return {};
  };
  const queueLookup = async (name: string) => {
    if (!names.includes(name)) throw new QueueDoesNotExist({ message: "missing", $metadata: {} });
    return {};
  };
  return {
    sqs: { getQueue: queueLookup },
    sns: { getTopic: lookup },
    lambda: { getFunction: lookup },
    dynamodb: { getTable: lookup },
  };
};

describe("refuseTakeover", () => {
  it("refuses a name that already exists outside the stack", async () => {
    await expect(
      refuseTakeover(existing("orders"), queueTemplate("orders"), context, []),
    ).rejects.toThrow(
      "AWS::SQS::Queue orders already exists outside this stack. Floci would take it over and delete it, with its data, if the stack fails or is deleted. Use another QueueName, or delete it first.",
    );
  });

  it("lets a name of the stack itself through, by ARN, URL or name", async () => {
    for (const own of [
      "arn:aws:sqs:ap-southeast-1:000000000000:orders",
      "http://localhost:4566/000000000000/orders",
      "orders",
    ]) {
      await expect(
        refuseTakeover(existing("orders"), queueTemplate("orders"), context, [
          { type: "AWS::SQS::Queue", id: own },
        ]),
      ).resolves.toBeUndefined();
    }
  });

  it("refuses a queue named like a table of the stack, lets a same-type name through", async () => {
    const table = { type: "AWS::DynamoDB::Table", id: "orders" };
    await expect(
      refuseTakeover(existing("orders"), queueTemplate("orders"), context, [table]),
    ).rejects.toThrow("AWS::SQS::Queue orders already exists outside this stack.");
    await expect(
      refuseTakeover(existing("orders"), queueTemplate("orders"), context, [
        { type: "AWS::SQS::Queue", id: "orders" },
      ]),
    ).resolves.toBeUndefined();
  });

  it.each([
    ["AWS::SQS::Queue", "QueueName", "sqs", "getQueue"],
    ["AWS::SNS::Topic", "TopicName", "sns", "getTopic"],
    ["AWS::Lambda::Function", "FunctionName", "lambda", "getFunction"],
    ["AWS::DynamoDB::Table", "TableName", "dynamodb", "getTable"],
  ] as const)("looks %s up with its own lookup", async (type, property, service, getter) => {
    const lookups = { ...existing(), [service]: { [getter]: async () => ({}) } };
    const template = `Resources:\n  R:\n    Type: ${type}\n    Properties:\n      ${property}: x\n`;
    await expect(refuseTakeover(lookups, template, context, [])).rejects.toThrow(
      `${type} x already exists outside this stack.`,
    );
  });

  it("stops on an error that is not a missing resource", async () => {
    const lookups = {
      ...existing(),
      sqs: {
        getQueue: async () => {
          throw Object.assign(new Error("boom"), { $metadata: { httpStatusCode: 500 } });
        },
      },
    };
    await expect(refuseTakeover(lookups, queueTemplate("orders"), context, [])).rejects.toThrow(
      "boom",
    );
  });

  it("treats a 400 QueueDoesNotExist as a free name", async () => {
    const lookups = {
      ...existing(),
      sqs: {
        getQueue: async () => {
          throw new QueueDoesNotExist({ message: "gone", $metadata: {} });
        },
      },
    };
    await expect(
      refuseTakeover(lookups, queueTemplate("orders"), context, []),
    ).resolves.toBeUndefined();
  });

  it("treats an SNS NotFoundException without a 404 status as free", async () => {
    const lookups = {
      ...existing(),
      sns: {
        getTopic: async () => {
          throw new NotFoundException({ message: "x", $metadata: {} });
        },
      },
    };
    const template =
      "Resources:\n  T:\n    Type: AWS::SNS::Topic\n    Properties:\n      TopicName: orders\n";
    await expect(refuseTakeover(lookups, template, context, [])).resolves.toBeUndefined();
  });

  it("lets a free name through", async () => {
    await expect(
      refuseTakeover(existing("other"), queueTemplate("orders"), context, []),
    ).resolves.toBeUndefined();
  });

  it("refuses a name that comes from Ref", async () => {
    const template = queueTemplate(
      "!Ref N",
      "Parameters:\n  N:\n    Type: String\n    Default: orders\n",
    );
    await expect(refuseTakeover(existing("orders"), template, context, [])).rejects.toThrow(
      "AWS::SQS::Queue orders already exists outside this stack.",
    );
  });
});

describe("readOwnResources", () => {
  it("maps the stack's resources", async () => {
    await expect(
      readOwnResources("app", async () => [
        { ResourceType: "AWS::SQS::Queue", PhysicalResourceId: "q" },
        {},
      ]),
    ).resolves.toEqual([
      { type: "AWS::SQS::Queue", id: "q" },
      { type: "", id: "" },
    ]);
  });

  it("fails closed with a clear message", async () => {
    await expect(
      readOwnResources("app", async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow(unreadResourcesMessage("app", "boom"));
    expect(unreadResourcesMessage("app", "boom")).toBe(
      "Couldn't read the resources of stack app to check the template: boom.",
    );
  });
});
