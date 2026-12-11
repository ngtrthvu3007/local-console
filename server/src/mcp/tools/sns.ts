import { z } from "zod";
import { awsManagedAlias } from "@localconsole/core/kms";
import { lastArnPart, withQuery } from "@localconsole/core/shared";
import {
  CREATE_TOPIC_DEFAULTS,
  createSubscriptionSchema,
  createTopicSchema,
  DEFAULT_SMS_TYPE,
  filterPolicyError,
  HTTP_PROTOCOLS,
  isLocalUrl,
  LOCAL_URL_WARNING,
  matchesSearch,
  PUBLISH_DEFAULTS,
  publishSchema,
  publishSmsSchema,
  SEARCH_PARAMS,
  SMS_NUMBER_NOTE,
  SNS_KEY_SERVICE,
  SNS_SERVICE_ID,
  snsRoutes,
  SUBSCRIPTION_DEFAULTS,
  subscriptionChanges,
  type Sms,
} from "@localconsole/core/sns";
import { APP_DATA_WARNING, LIST_METHOD } from "../constants.ts";
import { formInput, pageShape, required, requiredUnlessList } from "../input.ts";
import { bulkResult, ok, page, truncateText } from "../result.ts";
import {
  CREATES,
  defineTool,
  DESTROYS,
  READ_ONLY,
  UPDATES,
  type ToolContext,
  type ToolGroup,
} from "../tool.ts";

const topicName = z.string().trim().min(1, "Enter a topic name.").describe("Topic name.");
const subscriptionArn = z
  .string()
  .trim()
  .min(1, "Enter a subscription ARN.")
  .describe("SubscriptionArn from sns_read_topic method subscriptions.");
const subscriptionShape = createSubscriptionSchema.shape;

const topicUrl = ({ consoleUrl }: ToolContext, name: string) => consoleUrl(snsRoutes.topic(name));
const smsUrl = ({ consoleUrl }: ToolContext, search?: string) =>
  consoleUrl(withQuery(snsRoutes.sms, { [SEARCH_PARAMS.phone]: search || undefined }));

const withShortMessage = (sms: Sms) => {
  const { text, truncated } = truncateText(sms.Message);
  return { ...sms, Message: text, ...(truncated && { truncated }) };
};

const readTopic = defineTool({
  name: "sns_read_topic",
  description:
    "Reads SNS topics. method list: every topic with its type and subscription count; get: one topic; subscriptions: the subscriptions of a topic with protocol, endpoint, raw delivery and filter policy.",
  inputSchema: z
    .object({
      method: z.enum([LIST_METHOD, "get", "subscriptions"]),
      topic: z.string().trim().optional().describe("Topic name. Required unless method is list."),
      ...pageShape,
    })
    .superRefine(requiredUnlessList("topic")),
  annotations: READ_ONLY,
  handler: async ({ method, topic, limit, nextToken }, context) => {
    const { sns } = context.services;
    if (method === LIST_METHOD)
      return ok(
        page(await sns.listTopics(), limit, nextToken),
        context.consoleUrl(snsRoutes.topics),
      );

    const target = await sns.getTopic(required(topic, "topic"));
    if (method === "get") return ok(target, topicUrl(context, target.name));

    return ok(
      page(await sns.listSubscriptions(target.arn), limit, nextToken),
      topicUrl(context, target.name),
    );
  },
});

const readSms = defineTool({
  name: "sns_read_sms",
  description: `Reads the text messages apps sent through SNS in this region (Floci keeps them instead of sending), newest first, filtered by search (phone number or text). ${APP_DATA_WARNING}`,
  inputSchema: z.object({
    search: z.string().default("").describe("Phone number or message contains this text."),
    ...pageShape,
  }),
  annotations: READ_ONLY,
  handler: async ({ search, limit, nextToken }, context) => {
    const matching = (await context.services.sns.listSms()).filter((sms) =>
      matchesSearch(sms, search),
    );
    const { items, ...rest } = page(matching, limit, nextToken);

    return ok({ ...rest, items: items.map(withShortMessage) }, smsUrl(context, search));
  },
});

const createTopic = defineTool({
  name: "sns_create_topic",
  description: `Creates an SNS topic, like Create topic in the console. A FIFO topic name must end with .fifo. encrypted uses kmsKeyId, or ${awsManagedAlias(SNS_KEY_SERVICE)} when kmsKeyId is empty. Fails if a topic with that name exists.`,
  inputSchema: formInput(createTopicSchema, CREATE_TOPIC_DEFAULTS, {}),
  annotations: CREATES,
  handler: async (input, context) => {
    const { sns } = context.services;
    await sns.createTopic(input);
    return ok(await sns.getTopic(input.name), topicUrl(context, input.name));
  },
});

const deleteTopic = defineTool({
  name: "sns_delete_topic",
  description: "Deletes an SNS topic and its subscriptions.",
  inputSchema: z.object({ topic: topicName }),
  annotations: DESTROYS,
  handler: async ({ topic }, context) => {
    const { sns } = context.services;
    const target = await sns.getTopic(topic);
    return bulkResult(await sns.deleteTopics([target]), context.consoleUrl(snsRoutes.topics));
  },
});

const publishMessage = defineTool({
  name: "sns_publish_message",
  description:
    'Publishes a message to an SNS topic, like Publish message in the console: SNS delivers it to every subscription whose filter policy matches. attributes are the message attributes filter policies match by default. A FIFO topic needs groupId, and dedupId unless content-based deduplication is on. Example: {"topic":"events","body":"{\\"id\\":42}","attributes":[{"name":"type","type":"String","value":"order"}]}',
  inputSchema: formInput(
    publishSchema({ fifo: false, contentBasedDedup: true }),
    PUBLISH_DEFAULTS,
    { topic: topicName },
  ),
  annotations: CREATES,
  handler: async ({ topic, ...message }, context) => {
    const { sns } = context.services;
    const target = await sns.getTopic(topic);
    const { MessageId } = await sns.publish(target, publishSchema(target).parse(message));

    return ok({ messageId: MessageId }, topicUrl(context, target.name));
  },
});

const createSubscription = defineTool({
  name: "sns_create_subscription",
  description:
    "Subscribes an SQS queue, a Lambda function or an HTTP(S) URL to an SNS topic, like Create subscription in the console. Set queueArn for protocol sqs, functionArn for lambda, url for http and https. A FIFO topic delivers only to SQS queues, and only a FIFO topic delivers to a FIFO queue. filterPolicy matches the message attributes, or the body with filterScope MessageBody. An HTTP(S) endpoint first gets a SubscriptionConfirmation and must call its SubscribeURL before it receives messages.",
  inputSchema: formInput(createSubscriptionSchema, SUBSCRIPTION_DEFAULTS, { topic: topicName }),
  annotations: CREATES,
  handler: async ({ topic, ...values }, context) => {
    const { sns } = context.services;
    const target = await sns.getTopic(topic);
    const { SubscriptionArn } = await sns.createSubscription(target, values);
    const local = HTTP_PROTOCOLS.includes(values.protocol) && isLocalUrl(values.url);

    return ok(
      { subscriptionArn: SubscriptionArn, ...(local && { warning: LOCAL_URL_WARNING }) },
      topicUrl(context, target.name),
    );
  },
});

const updateSubscription = defineTool({
  name: "sns_update_subscription",
  description:
    "Changes the filter policy and / or raw delivery of an SNS subscription, like Edit filter policy and Edit raw delivery in the console. Only the fields sent change. filterPolicy empty removes the filter; filterScope needs a filter policy.",
  inputSchema: z
    .object({
      subscriptionArn,
      filterPolicy: subscriptionShape.filterPolicy.optional(),
      filterScope: subscriptionShape.filterScope.optional(),
      rawDelivery: subscriptionShape.rawDelivery.optional(),
    })
    .superRefine(({ filterPolicy, filterScope, rawDelivery }, context) => {
      if ([filterPolicy, filterScope, rawDelivery].every((value) => value === undefined))
        context.addIssue({
          code: "custom",
          message: "Set at least one of filterPolicy, filterScope or rawDelivery.",
        });
      const error = filterPolicy === undefined ? undefined : filterPolicyError(filterPolicy);
      if (error) context.addIssue({ code: "custom", path: ["filterPolicy"], message: error });
    }),
  annotations: UPDATES,
  handler: async ({ subscriptionArn, ...changes }, context) => {
    const { sns } = context.services;
    const subscription = await sns.getSubscription(subscriptionArn);
    await sns.setSubscriptionAttributes(subscription, subscriptionChanges(changes, subscription));

    return ok(
      await sns.getSubscription(subscriptionArn),
      topicUrl(context, lastArnPart(subscription.topicArn)),
    );
  },
});

const deleteSubscription = defineTool({
  name: "sns_delete_subscription",
  description: "Deletes an SNS subscription: the topic stops delivering to its endpoint.",
  inputSchema: z.object({ subscriptionArn }),
  annotations: DESTROYS,
  handler: async ({ subscriptionArn }, context) => {
    const { sns } = context.services;
    const subscription = await sns.getSubscription(subscriptionArn);
    await sns.unsubscribe(subscription.arn);

    return ok({ deleted: subscription.arn }, topicUrl(context, lastArnPart(subscription.topicArn)));
  },
});

const publishSms = defineTool({
  name: "sns_publish_sms",
  description: `Sends a text message to a phone number through SNS, like Send text message in the console. ${SMS_NUMBER_NOTE} Read it back with sns_read_sms.`,
  inputSchema: formInput(publishSmsSchema, { type: DEFAULT_SMS_TYPE }, {}),
  annotations: CREATES,
  handler: async (input, context) => {
    const { MessageId } = await context.services.sns.publishSms(input);
    return ok({ messageId: MessageId }, smsUrl(context, input.phoneNumber));
  },
});

const deleteSms = defineTool({
  name: "sns_delete_sms",
  description:
    "Deletes every text message in Floci's SMS inbox, in every region: Floci can't delete one message or one region.",
  inputSchema: z.object({}),
  annotations: DESTROYS,
  handler: async (_input, context) => {
    await context.services.sns.clearSms();
    return ok({ deleted: true }, smsUrl(context));
  },
});

export const SNS_TOOLS: ToolGroup = {
  id: SNS_SERVICE_ID,
  tools: [
    readTopic,
    readSms,
    createTopic,
    deleteTopic,
    publishMessage,
    createSubscription,
    updateSubscription,
    deleteSubscription,
    publishSms,
    deleteSms,
  ],
};
