import { describe, expect, it, vi } from "vitest";
import {
  CreateTopicCommand,
  GetSubscriptionAttributesCommand,
  ListTopicsCommand,
  SNSClient,
  SubscribeCommand,
} from "@aws-sdk/client-sns";
import {
  FIFO_QUEUE_NEEDS_FIFO_TOPIC,
  FIFO_TOPIC_SQS_ONLY,
  FILTER_SCOPE_NEEDS_POLICY,
  RAW_DELIVERY_UNAVAILABLE,
  SUBSCRIPTION_ATTRIBUTES,
} from "#services/sns/constants.ts";
import {
  createSubscription,
  getSubscription,
  setSubscriptionAttributes,
} from "#services/sns/operations/subscriptions.ts";
import { createTopic } from "#services/sns/operations/topics.ts";
import { SUBSCRIPTION_DEFAULTS } from "#services/sns/schemas.ts";
import {
  subscriptionChanges,
  subscriptionTargetError,
  topicArn,
  type Subscription,
  type Topic,
} from "#services/sns/topics.ts";

const REGION = "us-east-1";
const FIFO_QUEUE_ARN = `arn:aws:sqs:${REGION}:000000000000:orders.fifo`;
const QUEUE_ARN = `arn:aws:sqs:${REGION}:000000000000:orders`;
const POLICY = '{"type":["order"]}';
const DEAD_LETTER_ARN = `arn:aws:sqs:${REGION}:000000000000:orders-dlq`;

const topicOf = (name: string, fifo = false): Topic => ({
  name,
  arn: topicArn(REGION, name),
  fifo,
  contentBasedDedup: false,
  subscriptions: 0,
});

const subscriptionOf = (changes: Partial<Subscription> = {}): Subscription => ({
  arn: `${topicArn(REGION, "events")}:id`,
  topicArn: topicArn(REGION, "events"),
  protocol: "sqs",
  endpoint: QUEUE_ARN,
  pending: false,
  rawDelivery: false,
  filterScope: "MessageAttributes",
  ...changes,
});

function fakeClient(responses: Record<string, unknown> = {}) {
  const client = new SNSClient({});
  const send = vi
    .spyOn(client, "send")
    .mockImplementation(async (command: object) => responses[command.constructor.name] ?? {});
  return { client, send };
}

describe("subscriptionTargetError", () => {
  it("lets a FIFO topic deliver only to SQS", () => {
    expect(subscriptionTargetError({ fifo: true }, "lambda", "")).toBe(FIFO_TOPIC_SQS_ONLY);
    expect(subscriptionTargetError({ fifo: true }, "https", "")).toBe(FIFO_TOPIC_SQS_ONLY);
    expect(subscriptionTargetError({ fifo: true }, "sqs", FIFO_QUEUE_ARN)).toBeUndefined();
  });

  it("keeps a standard topic away from FIFO queues", () => {
    expect(subscriptionTargetError({ fifo: false }, "sqs", FIFO_QUEUE_ARN)).toBe(
      FIFO_QUEUE_NEEDS_FIFO_TOPIC,
    );
    expect(subscriptionTargetError({ fifo: false }, "sqs", QUEUE_ARN)).toBeUndefined();
    expect(subscriptionTargetError({ fifo: false }, "lambda", "")).toBeUndefined();
  });
});

describe("subscriptionChanges", () => {
  const withPolicy = subscriptionOf({ filterPolicy: POLICY });

  it("sends only raw delivery when only rawDelivery is passed", () => {
    expect(subscriptionChanges({ rawDelivery: true }, withPolicy)).toEqual({
      [SUBSCRIPTION_ATTRIBUTES.rawDelivery]: "true",
    });
  });

  it("keeps the current policy when only the scope changes, scope first", () => {
    const changes = subscriptionChanges({ filterScope: "MessageBody" }, withPolicy);
    expect(changes).toEqual({
      [SUBSCRIPTION_ATTRIBUTES.filterScope]: "MessageBody",
      [SUBSCRIPTION_ATTRIBUTES.filterPolicy]: POLICY,
    });
    expect(Object.keys(changes)[0]).toBe(SUBSCRIPTION_ATTRIBUTES.filterScope);
  });

  it("keeps the current scope when only the policy changes", () => {
    expect(
      subscriptionChanges({ filterPolicy: POLICY }, subscriptionOf({ filterScope: "MessageBody" })),
    ).toEqual({
      [SUBSCRIPTION_ATTRIBUTES.filterScope]: "MessageBody",
      [SUBSCRIPTION_ATTRIBUTES.filterPolicy]: POLICY,
    });
  });

  it("removes the filter with an empty policy", () => {
    expect(subscriptionChanges({ filterPolicy: "" }, withPolicy)).toEqual({
      [SUBSCRIPTION_ATTRIBUTES.filterPolicy]: "",
    });
  });

  it("accepts the default scope without a policy, and changes nothing", () => {
    expect(subscriptionChanges({ filterScope: "MessageAttributes" }, subscriptionOf())).toEqual({});
  });

  it("refuses a scope without a policy", () => {
    expect(() => subscriptionChanges({ filterScope: "MessageBody" }, subscriptionOf())).toThrow(
      FILTER_SCOPE_NEEDS_POLICY,
    );
    expect(() =>
      subscriptionChanges({ filterScope: "MessageBody", filterPolicy: " " }, withPolicy),
    ).toThrow(FILTER_SCOPE_NEEDS_POLICY);
  });
});

describe("createSubscription", () => {
  it("sends the endpoint of the chosen protocol", async () => {
    const { client, send } = fakeClient();
    await createSubscription(client, topicOf("events"), {
      ...SUBSCRIPTION_DEFAULTS,
      protocol: "https",
      url: "https://h/x",
    });

    const command = send.mock.calls[0][0] as SubscribeCommand;
    expect(command).toBeInstanceOf(SubscribeCommand);
    expect(command.input).toMatchObject({
      TopicArn: topicArn(REGION, "events"),
      Protocol: "https",
      Endpoint: "https://h/x",
    });
  });

  it("sends nothing for a target the topic can't deliver to", async () => {
    const { client, send } = fakeClient();
    await expect(
      createSubscription(client, topicOf("events.fifo", true), {
        ...SUBSCRIPTION_DEFAULTS,
        protocol: "lambda",
        functionArn: "arn:aws:lambda:us-east-1:000000000000:function:f",
      }),
    ).rejects.toThrow(FIFO_TOPIC_SQS_ONLY);
    expect(send).not.toHaveBeenCalled();
  });
});

describe("getSubscription", () => {
  it("reads protocol, endpoint and topic from the attributes", async () => {
    const arn = `${topicArn(REGION, "events")}:id`;
    const { client, send } = fakeClient({
      GetSubscriptionAttributesCommand: {
        Attributes: {
          TopicArn: topicArn(REGION, "events"),
          Protocol: "lambda",
          Endpoint: "arn:aws:lambda:us-east-1:000000000000:function:f",
          RawMessageDelivery: "false",
          FilterPolicy: POLICY,
          RedrivePolicy: JSON.stringify({ deadLetterTargetArn: DEAD_LETTER_ARN }),
        },
      },
    });

    expect(await getSubscription(client, arn)).toMatchObject({
      arn,
      topicArn: topicArn(REGION, "events"),
      protocol: "lambda",
      endpoint: "arn:aws:lambda:us-east-1:000000000000:function:f",
      filterPolicy: POLICY,
      filterScope: "MessageAttributes",
      deadLetterArn: DEAD_LETTER_ARN,
    });
    expect(send.mock.calls[0][0]).toBeInstanceOf(GetSubscriptionAttributesCommand);
  });

  it("leaves out a dead-letter queue it can't read", async () => {
    const { client } = fakeClient({
      GetSubscriptionAttributesCommand: { Attributes: { RedrivePolicy: "{broken" } },
    });

    const arn = `${topicArn(REGION, "events")}:id`;
    expect((await getSubscription(client, arn)).deadLetterArn).toBeUndefined();
  });
});

describe("setSubscriptionAttributes", () => {
  it("refuses raw delivery on a Lambda subscription", async () => {
    const { client, send } = fakeClient();
    await expect(
      setSubscriptionAttributes(client, subscriptionOf({ protocol: "lambda" }), {
        [SUBSCRIPTION_ATTRIBUTES.rawDelivery]: "true",
      }),
    ).rejects.toThrow(RAW_DELIVERY_UNAVAILABLE);
    expect(send).not.toHaveBeenCalled();
  });

  it("changes the filter of a Lambda subscription", async () => {
    const { client, send } = fakeClient();
    await setSubscriptionAttributes(client, subscriptionOf({ protocol: "lambda" }), {
      [SUBSCRIPTION_ATTRIBUTES.filterPolicy]: POLICY,
    });
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe("createTopic", () => {
  const input = {
    name: "events",
    type: "standard" as const,
    contentBasedDedup: false,
    encrypted: false,
    kmsKeyId: "",
  };

  it("refuses a name that is taken", async () => {
    const { client, send } = fakeClient({
      ListTopicsCommand: { Topics: [{ TopicArn: topicArn(REGION, "events") }] },
    });
    await expect(createTopic(client, input)).rejects.toThrow(
      "A topic named events already exists.",
    );
    expect(send.mock.calls.map(([command]) => command.constructor)).toEqual([ListTopicsCommand]);
  });

  it("creates a new topic", async () => {
    const { client, send } = fakeClient({ ListTopicsCommand: { Topics: [] } });
    await createTopic(client, input);
    expect(send.mock.calls[1][0]).toBeInstanceOf(CreateTopicCommand);
  });
});
