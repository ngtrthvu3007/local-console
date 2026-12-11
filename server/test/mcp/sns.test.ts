import { describe, expect, it } from "vitest";
import { z } from "zod";
import { SMS_NUMBER_NOTE } from "@localconsole/core/sns";
import { APP_DATA_WARNING, DEFAULT_GROUPS } from "../../src/mcp/constants.ts";
import { SNS_TOOLS } from "../../src/mcp/tools/sns.ts";
import { toolKit } from "./toolKit.ts";

const { tool, namesWith, messagesOf } = toolKit(SNS_TOOLS);

const propertiesOf = (name: string) =>
  (z.toJSONSchema(tool(name).inputSchema, { io: "input" }) as any).properties;

const SUBSCRIPTION_ARN = "arn:aws:sns:us-east-1:000000000000:events:id";

describe("SNS tools", () => {
  it("has the 10 tools of the spec", () => {
    expect(SNS_TOOLS.tools.map((item) => item.name)).toEqual([
      "sns_read_topic",
      "sns_read_sms",
      "sns_create_topic",
      "sns_delete_topic",
      "sns_publish_message",
      "sns_create_subscription",
      "sns_update_subscription",
      "sns_delete_subscription",
      "sns_publish_sms",
      "sns_delete_sms",
    ]);
  });

  it("is not a default group", () => {
    expect(DEFAULT_GROUPS).not.toContain(SNS_TOOLS.id);
  });

  it("marks read, update and destructive tools", () => {
    expect(namesWith("readOnlyHint")).toEqual(["sns_read_topic", "sns_read_sms"]);
    expect(namesWith("destructiveHint")).toEqual([
      "sns_delete_topic",
      "sns_delete_subscription",
      "sns_delete_sms",
    ]);
    expect(tool("sns_update_subscription").annotations.idempotentHint).toBe(true);
  });

  it("needs a topic unless the method is list", () => {
    expect(messagesOf("sns_read_topic", { method: "get" })).toEqual([
      'Enter topic for method "get".',
    ]);
    expect(messagesOf("sns_read_topic", { method: "list" })).toBeUndefined();
  });

  it("checks create topic with the form schema and fills the form defaults", () => {
    expect(messagesOf("sns_create_topic", { topic: "events.fifo" })).toEqual([
      expect.stringMatching(/Only FIFO/),
    ]);
    expect(tool("sns_create_topic").inputSchema.parse({ topic: "events" })).toEqual({
      name: "events",
      type: "standard",
      contentBasedDedup: false,
      encrypted: false,
      kmsKeyId: "",
    });
  });

  it("takes a number as a message attribute value", () => {
    const parsed = tool("sns_publish_message").inputSchema.parse({
      topic: "events",
      message: "hi",
      attributes: [{ name: "count", type: "Number", value: 5 }],
    }) as { attributes: { value: string }[] };
    expect(parsed.attributes[0].value).toBe("5");
  });

  it("explains the SMS tools", () => {
    expect(tool("sns_publish_sms").description).toContain(SMS_NUMBER_NOTE);
    expect(tool("sns_publish_sms").description).not.toContain("Any number works");
    expect(tool("sns_read_sms").description).toContain(APP_DATA_WARNING);
    expect(tool("sns_delete_sms").description).toContain("every region");
    expect(tool("sns_delete_topic").description).toContain("its subscriptions");
  });

  it("describes the subscription fields", () => {
    const properties = propertiesOf("sns_create_subscription");
    expect(properties.filterPolicy.description).toContain('{"type":["order"]}');
    expect(properties.url.description).toContain("host.docker.internal");
    expect(properties.queue.description).toContain("name or ARN");
    expect(properties.function.description).toContain("name or ARN");
    expect(properties.queueArn).toBeUndefined();
    expect(properties.functionArn).toBeUndefined();
  });

  it("needs a field to update and a JSON object as filter policy", () => {
    expect(messagesOf("sns_update_subscription", { subscriptionArn: SUBSCRIPTION_ARN })).toEqual([
      "Set at least one of filterPolicy, filterScope or rawDelivery.",
    ]);
    expect(
      messagesOf("sns_update_subscription", {
        subscriptionArn: SUBSCRIPTION_ARN,
        filterPolicy: "{bad",
      }),
    ).toHaveLength(1);
    expect(
      messagesOf("sns_update_subscription", {
        subscriptionArn: SUBSCRIPTION_ARN,
        rawDelivery: true,
      }),
    ).toBeUndefined();
  });
});

describe("SNS names, ARNs and results", () => {
  const { run } = toolKit(SNS_TOOLS);
  const topic = { name: "events", arn: "arn:aws:sns:us-east-1:000000000000:events", fifo: false };

  it("advertises the nouns of the resources", () => {
    expect(propertiesOf("sns_create_topic").topic).toBeDefined();
    expect(propertiesOf("sns_create_topic").name).toBeUndefined();
    expect(propertiesOf("sns_publish_message").message).toBeDefined();
    expect(propertiesOf("sns_publish_message").body).toBeUndefined();
  });

  it("subscribes a queue and a function by name or ARN", async () => {
    const created: { protocol: string; queueArn: string; functionArn: string }[] = [];
    const services = {
      sns: {
        getTopic: async () => topic,
        createSubscription: async (_topic: object, values: (typeof created)[number]) => {
          created.push(values);
          return { SubscriptionArn: "sub" };
        },
      },
      sqs: {
        getQueue: async (name: string) => ({ arn: `arn:aws:sqs:us-east-1:000000000000:${name}` }),
      },
      lambda: {
        getFunction: async (name: string) => ({
          Configuration: { FunctionArn: `arn:aws:lambda:us-east-1:000000000000:function:${name}` },
        }),
      },
    };
    const send = (input: object) =>
      run("sns_create_subscription", { topic: "events", ...input }, services);

    await send({ protocol: "sqs", queue: "orders" });
    await send({ protocol: "sqs", queue: "arn:aws:sqs:us-east-1:000000000000:other" });
    await send({ protocol: "lambda", function: "resize" });

    expect(created.map((item) => item.queueArn || item.functionArn)).toEqual([
      "arn:aws:sqs:us-east-1:000000000000:orders",
      "arn:aws:sqs:us-east-1:000000000000:other",
      "arn:aws:lambda:us-east-1:000000000000:function:resize",
    ]);
  });

  it("returns subscriptions with subscriptionArn and SMS with camelCase fields", async () => {
    const subscriptions = await run(
      "sns_read_topic",
      { method: "subscriptions", topic: "events" },
      {
        sns: {
          getTopic: async () => topic,
          listSubscriptions: async () => [
            {
              arn: SUBSCRIPTION_ARN,
              topicArn: topic.arn,
              protocol: "sqs",
              endpoint: "q",
              pending: false,
              rawDelivery: true,
              filterScope: "MessageAttributes",
            },
          ],
        },
      },
    );
    expect(subscriptions.structuredContent!.items).toEqual([
      {
        subscriptionArn: SUBSCRIPTION_ARN,
        protocol: "sqs",
        endpoint: "q",
        rawDelivery: true,
        filterScope: "MessageAttributes",
      },
    ]);

    const sms = await run(
      "sns_read_sms",
      {},
      {
        sns: {
          listSms: async () => [
            {
              Id: "1",
              Region: "us-east-1",
              PhoneNumber: "+84901234567",
              Message: "hi",
              Timestamp: "2026-01-02T03:04:05.000Z",
            },
          ],
        },
      },
    );
    expect(sms.structuredContent!.items).toEqual([
      {
        id: "1",
        phoneNumber: "+84901234567",
        message: "hi",
        region: "us-east-1",
        sentAt: "2026-01-02T03:04:05.000Z",
      },
    ]);
  });
});
