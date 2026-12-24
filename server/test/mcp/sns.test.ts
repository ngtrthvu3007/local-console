import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { SMS_NUMBER_NOTE } from "@localconsole/core/sns";
import { APP_DATA_WARNING, DEFAULT_GROUPS } from "../../src/mcp/constants.ts";
import { SNS_TOOLS } from "../../src/mcp/tools/sns.ts";
import { toolKit } from "./toolKit.ts";

const { tool, namesWith, messagesOf } = toolKit(SNS_TOOLS);

const propertiesOf = (name: string) =>
  (z.toJSONSchema(tool(name).inputSchema, { io: "input" }) as any).properties;

const SUBSCRIPTION_ARN = "arn:aws:sns:us-east-1:000000000000:events:id";
const DLQ_ARN = "arn:aws:sqs:us-east-1:000000000000:events-dlq";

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
    expect(messagesOf("sns_create_topic", { topic: "events", kmsKeyId: "alias/app" })).toEqual([
      "Set encrypted to true to use kmsKeyId.",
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

  it("takes message attributes as an object too", () => {
    const parsed = tool("sns_publish_message").inputSchema.parse({
      topic: "events",
      message: "hi",
      attributes: { type: "paid", amount: 5 },
    }) as { attributes: unknown[] };
    expect(parsed.attributes).toEqual([
      { name: "type", type: "String", value: "paid" },
      { name: "amount", type: "Number", value: "5" },
    ]);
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

  interface Created {
    protocol: string;
    queueArn: string;
    functionArn: string;
  }

  const subscribe = (input: object, created: Created[]) =>
    run(
      "sns_create_subscription",
      { topic: "events", ...input },
      {
        sns: {
          getTopic: async () => topic,
          createSubscription: async (_topic: object, values: Created) => {
            created.push(values);
            return { SubscriptionArn: "sub" };
          },
        },
        sqs: {
          getQueue: async (name: string) => ({ arn: `arn:aws:sqs:us-east-1:000000000000:${name}` }),
        },
        lambda: {
          getFunction: async (name: string) => ({
            Configuration: {
              FunctionArn: `arn:aws:lambda:us-east-1:000000000000:function:${name}`,
            },
          }),
        },
      },
    );

  it.each([
    ["sqs", { queue: "orders" }],
    ["lambda", { function: "resize" }],
    ["https", { url: "https://example.com/hook" }],
    ["http", { url: "http://example.com/hook" }],
  ])("tells protocol %s from the field sent", async (protocol, input) => {
    const created: Created[] = [];
    await subscribe(input, created);
    expect(created).toMatchObject([{ protocol }]);
  });

  const ONE_TARGET =
    "Send exactly one of queue, function and url; protocol, when sent, must match it.";

  it.each([
    [{}, ONE_TARGET],
    [{ queue: "orders", url: "http://example.com" }, ONE_TARGET],
    [{ protocol: "lambda", queue: "orders" }, ONE_TARGET],
    [{ queue: "orders", filterScope: "MessageBody" }, "filterScope needs a filterPolicy."],
    [
      { function: "resize", rawDelivery: true },
      "Set protocol to sqs or http or https to use rawDelivery.",
    ],
  ])("refuses %j instead of dropping a field", async (input, message) => {
    const created: Created[] = [];
    const result = await subscribe(input, created);

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(message);
    expect(created).toEqual([]);
  });

  it("accepts the default filterScope that sns_read_topic returns", async () => {
    const created: Created[] = [];
    await subscribe({ queue: "orders", filterScope: "MessageAttributes" }, created);
    expect(created).toHaveLength(1);
  });

  it("returns an existing topic with existed instead of failing", async () => {
    const createTopic = vi.fn();
    const services = (exists: boolean) => ({
      sns: { topicExists: async () => exists, createTopic, getTopic: async () => topic },
    });

    const created = await run("sns_create_topic", { topic: "events" }, services(false));
    expect(created.structuredContent).toMatchObject({ name: "events" });
    expect(created.structuredContent).not.toHaveProperty("existed");
    expect(createTopic).toHaveBeenCalledTimes(1);

    const again = await run("sns_create_topic", { topic: "events" }, services(true));
    expect(again.isError).toBeFalsy();
    expect(again.structuredContent).toMatchObject({ name: "events", existed: true });
    expect(createTopic).toHaveBeenCalledTimes(1);
    expect(tool("sns_create_topic").description).toContain("existed");
  });

  it("refuses groupId on a standard topic", async () => {
    const result = await run(
      "sns_publish_message",
      { topic: "events", message: "x", groupId: "g" },
      { sns: { getTopic: async () => topic } },
    );
    expect(result.content[0].text).toBe("groupId is for FIFO queues and topics only.");
  });

  it("subscribes a queue and a function by name or ARN", async () => {
    const created: Created[] = [];
    const send = (input: object) => subscribe(input, created);

    await send({ protocol: "sqs", queue: "orders", filterPolicy: { type: ["new"] } });
    expect(created[0]).toMatchObject({ filterPolicy: '{"type":["new"]}' });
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
              deadLetterArn: DLQ_ARN,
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
        deadLetterQueue: DLQ_ARN,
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
