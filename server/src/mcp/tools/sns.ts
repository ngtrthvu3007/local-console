import { z } from "zod";
import { awsManagedAlias } from "@localconsole/core/kms";
import { lastArnPart, withQuery } from "@localconsole/core/shared";
import {
  CREATE_TOPIC_DEFAULTS,
  createSubscriptionSchema,
  createTopicSchema,
  DEFAULT_FILTER_SCOPE,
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
  sentAt,
  type Sms,
  SMS_NUMBER_NOTE,
  SNS_KEY_SERVICE,
  SNS_SERVICE_ID,
  snsRoutes,
  type Subscription,
  SUBSCRIPTION_DEFAULTS,
  subscriptionChanges,
} from "@localconsole/core/sns";
import { APP_DATA_WARNING, GET_METHOD, LIST_METHOD } from "../constants.ts";
import {
  epochMsToIso,
  formInput,
  jsonInput,
  messageAttributesInput,
  onlyWith,
  pageShape,
  parseForm,
  refuseFifoFields,
  refuseUnused,
  renamedFormInput,
  required,
  requiredUnlessList,
  sentFields,
  withoutEmpty,
  nameOf,
} from "../input.ts";
import { checkKmsKey, toArn, topicNamed } from "../references.ts";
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

const topicName = nameOf("topic name").describe("Topic name or ARN.");
const subscriptionArn = nameOf("subscription ARN").describe(
  "From sns_read_topic method subscriptions.",
);
const subscriptionShape = createSubscriptionSchema.shape;
const filterPolicyInput = jsonInput.describe(
  'Filter policy: an object or JSON text, e.g. {"type":["order"]}. Empty = every message.',
);

const topicUrl = ({ consoleUrl }: ToolContext, name: string) => consoleUrl(snsRoutes.topic(name));
const smsUrl = ({ consoleUrl }: ToolContext, search?: string) =>
  consoleUrl(withQuery(snsRoutes.sms, { [SEARCH_PARAMS.phone]: search || undefined }));

const smsSummary = (sms: Sms) => {
  const { text, truncated } = truncateText(sms.Message);

  return withoutEmpty({
    id: sms.Id,
    phoneNumber: sms.PhoneNumber,
    message: text,
    subject: sms.Subject,
    region: sms.Region,
    sentAt: epochMsToIso(sentAt(sms)),
    truncated: truncated || undefined,
  });
};

const subscriptionSummary = (subscription: Subscription) =>
  withoutEmpty({
    subscriptionArn: subscription.arn,
    protocol: subscription.protocol,
    endpoint: subscription.endpoint,
    pending: subscription.pending || undefined,
    rawDelivery: subscription.rawDelivery,
    filterPolicy: subscription.filterPolicy,
    filterScope: subscription.filterScope,
    deadLetterQueue: subscription.deadLetterArn,
  });

const readTopic = defineTool({
  name: "sns_read_topic",
  description:
    "Reads SNS topics. method list: topics with type and subscription count; get: one topic; subscriptions: protocol, endpoint, raw delivery, filter policy and dead-letter queue of a topic's subscriptions.",
  inputSchema: z
    .strictObject({
      method: z.enum([LIST_METHOD, GET_METHOD, "subscriptions"]),
      topic: z
        .string()
        .trim()
        .optional()
        .describe("Topic name or ARN. Required unless method is list."),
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

    const target = await topicNamed(context.services, required(topic, "topic"));
    if (method === GET_METHOD) return ok(target, topicUrl(context, target.name));

    const { items, ...rest } = page(await sns.listSubscriptions(target.arn), limit, nextToken);

    return ok({ ...rest, items: items.map(subscriptionSummary) }, topicUrl(context, target.name));
  },
});

const readSms = defineTool({
  name: "sns_read_sms",
  description: `Reads the text messages apps sent through SNS in this region (Floci keeps them), newest first, filtered by search (phone number or text). ${APP_DATA_WARNING}`,
  inputSchema: z.strictObject({
    search: z.string().default("").describe("Phone number or message contains this text."),
    ...pageShape,
  }),
  annotations: READ_ONLY,
  handler: async ({ search, limit, nextToken }, context) => {
    const matching = (await context.services.sns.listSms()).filter((sms) =>
      matchesSearch(sms, search),
    );
    const { items, ...rest } = page(matching, limit, nextToken);

    return ok({ ...rest, items: items.map(smsSummary) }, smsUrl(context, search));
  },
});

const createTopic = defineTool({
  name: "sns_create_topic",
  description: `Creates an SNS topic. A FIFO topic name must end with .fifo. encrypted uses kmsKeyId, or ${awsManagedAlias(SNS_KEY_SERVICE)} when kmsKeyId is empty. A topic with that name is not changed: existed is true and the existing topic comes back.`,
  inputSchema: renamedFormInput(
    createTopicSchema,
    CREATE_TOPIC_DEFAULTS,
    {},
    { name: { to: "topic", describe: "Topic name." } },
  )
    .superRefine(onlyWith("encrypted", { kmsKeyId: [true] }))
    .superRefine(onlyWith("type", { contentBasedDedup: ["fifo"] })),
  annotations: CREATES,
  handler: async (input, context) => {
    const { sns } = context.services;
    await checkKmsKey(context.services, input.kmsKeyId);
    const existed = await sns.topicExists(input.name);
    if (!existed) await sns.createTopic(input);

    return ok(
      { ...(await sns.getTopic(input.name)), ...(existed && { existed }) },
      topicUrl(context, input.name),
    );
  },
});

const deleteTopic = defineTool({
  name: "sns_delete_topic",
  description: "Deletes an SNS topic and its subscriptions.",
  inputSchema: z.strictObject({ topic: topicName }),
  annotations: DESTROYS,
  handler: async ({ topic }, context) => {
    const { sns } = context.services;
    const target = await topicNamed(context.services, topic);
    return bulkResult(await sns.deleteTopics([target]), context.consoleUrl(snsRoutes.topics));
  },
});

const publishMessage = defineTool({
  name: "sns_publish_message",
  description:
    "Publishes a message to an SNS topic: SNS delivers it to every subscription whose filter policy matches. attributes are what filter policies match by default. A FIFO topic needs groupId, and dedupId unless content-based deduplication is on.",
  inputSchema: renamedFormInput(
    publishSchema({ fifo: false, contentBasedDedup: true }),
    PUBLISH_DEFAULTS,
    { topic: topicName },
    {
      body: { to: "message", describe: "Message body." },
      attributes: {
        to: "attributes",
        input: messageAttributesInput,
      },
    },
  ),
  annotations: CREATES,
  handler: async ({ topic, ...message }, context) => {
    const { sns } = context.services;
    const target = await topicNamed(context.services, topic);
    if (!target.fifo) refuseFifoFields(message);
    const { MessageId } = await sns.publish(
      target,
      parseForm(publishSchema(target), message, { body: "message" }),
    );

    return ok({ messageId: MessageId }, topicUrl(context, target.name));
  },
});

const RAW_DELIVERY_USE = { rawDelivery: ["sqs", ...HTTP_PROTOCOLS] };

function protocolOf({
  protocol,
  queue,
  function: fn,
  url,
}: Partial<Record<"protocol" | "queue" | "function" | "url", string>>) {
  const found = [
    queue && "sqs",
    fn && "lambda",
    url && (url.startsWith("https:") ? "https" : "http"),
  ].filter(Boolean);
  if (found.length !== 1 || (protocol && protocol !== found[0]))
    throw new Error(
      "Send exactly one of queue, function and url; protocol, when sent, must match it.",
    );
  return found[0];
}

const createSubscription = defineTool({
  name: "sns_create_subscription",
  description:
    "Subscribes an SQS queue, a Lambda function or an HTTP(S) URL to an SNS topic. Send one of queue, function (name or ARN) and url. A FIFO topic delivers only to SQS queues; a FIFO queue needs a FIFO topic. filterPolicy matches message attributes, or the body with filterScope MessageBody. An HTTP(S) endpoint must call the SubscribeURL of its SubscriptionConfirmation before it gets messages.",
  inputSchema: z.strictObject({
    topic: topicName,
    protocol: subscriptionShape.protocol.optional().describe("Default: from the field you send."),
    queue: z.string().optional().describe("SQS queue name or ARN."),
    function: z.string().optional().describe("Lambda function name or ARN."),
    url: subscriptionShape.url.optional(),
    rawDelivery: subscriptionShape.rawDelivery.optional(),
    filterPolicy: filterPolicyInput.optional(),
    filterScope: subscriptionShape.filterScope.optional(),
  }),
  annotations: CREATES,
  handler: async ({ topic, queue, function: fn, ...sent }, context) => {
    const { sns } = context.services;
    const protocol = protocolOf({ ...sent, queue, function: fn });
    refuseUnused("protocol", RAW_DELIVERY_USE, { ...sent, protocol });
    if (sent.filterScope && sent.filterScope !== DEFAULT_FILTER_SCOPE && !sent.filterPolicy)
      throw new Error("filterScope needs a filterPolicy.");

    const target = await topicNamed(context.services, topic);
    const values = parseForm(
      createSubscriptionSchema,
      {
        ...SUBSCRIPTION_DEFAULTS,
        ...sentFields(sent),
        protocol,
        ...(queue && { queueArn: await toArn(context.services, "sqs", queue) }),
        ...(fn && { functionArn: await toArn(context.services, "lambda", fn) }),
      },
      { queueArn: "queue", functionArn: "function" },
    );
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
    "Changes the filter policy and / or raw delivery of an SNS subscription. Only the fields sent change. filterPolicy empty removes the filter; filterScope needs a filter policy.",
  inputSchema: z
    .strictObject({
      subscriptionArn,
      filterPolicy: filterPolicyInput.optional(),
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
      subscriptionSummary(await sns.getSubscription(subscriptionArn)),
      topicUrl(context, lastArnPart(subscription.topicArn)),
    );
  },
});

const deleteSubscription = defineTool({
  name: "sns_delete_subscription",
  description: "Deletes an SNS subscription: the topic stops delivering to its endpoint.",
  inputSchema: z.strictObject({ subscriptionArn }),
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
  description: `Sends a text message to a phone number through SNS. ${SMS_NUMBER_NOTE} Read it back with sns_read_sms.`,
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
  inputSchema: z.strictObject({}),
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
