import {
  GetSubscriptionAttributesCommand,
  paginateListSubscriptions,
  paginateListSubscriptionsByTopic,
  SetSubscriptionAttributesCommand,
  SubscribeCommand,
  UnsubscribeCommand,
  type SNSClient,
  type Subscription as ListedSubscription,
} from "@aws-sdk/client-sns";
import { collectPages } from "#shared/aws/pagination.ts";
import { runEach } from "#shared/utils/bulk.ts";
import { ATTRIBUTE_TRUE } from "#services/sqs/constants.ts";
import type { z } from "zod";
import {
  RAW_DELIVERY_PROTOCOLS,
  RAW_DELIVERY_UNAVAILABLE,
  SUBSCRIPTION_ATTRIBUTES,
} from "#services/sns/constants.ts";
import type { createSubscriptionSchema } from "#services/sns/schemas.ts";
import {
  subscriptionTargetError,
  toSubscription,
  type Subscription,
  type Topic,
} from "#services/sns/topics.ts";

export type CreateSubscriptionInput = z.output<typeof createSubscriptionSchema>;

// Floci holds few subscriptions, so read each one's attributes in parallel
const describeAll = (sns: SNSClient, listed: ListedSubscription[]) =>
  Promise.all(
    listed.map(async (item) => {
      const { Attributes = {} } = await sns.send(
        new GetSubscriptionAttributesCommand({ SubscriptionArn: item.SubscriptionArn }),
      );

      return toSubscription(item, Attributes);
    }),
  );

export async function listSubscriptions(sns: SNSClient, topicArn: string) {
  const paginator = paginateListSubscriptionsByTopic({ client: sns }, { TopicArn: topicArn });
  return describeAll(sns, await collectPages(paginator, (page) => page.Subscriptions));
}

// SNS has no lookup by endpoint: ListSubscriptions, then filter by Endpoint
export async function listSubscriptionsOfEndpoint(
  sns: SNSClient,
  matches: (endpoint: string) => boolean,
) {
  const listed = await collectPages(
    paginateListSubscriptions({ client: sns }, {}),
    (page) => page.Subscriptions,
  );
  return describeAll(
    sns,
    listed.filter(({ Endpoint = "" }) => matches(Endpoint)),
  );
}

export async function getSubscription(sns: SNSClient, arn: string) {
  const { Attributes = {} } = await sns.send(
    new GetSubscriptionAttributesCommand({ SubscriptionArn: arn }),
  );

  return toSubscription(
    {
      SubscriptionArn: arn,
      TopicArn: Attributes.TopicArn,
      Protocol: Attributes.Protocol,
      Endpoint: Attributes.Endpoint,
    },
    Attributes,
  );
}

const endpointOf = (input: CreateSubscriptionInput) =>
  ({
    sqs: input.queueArn,
    lambda: input.functionArn,
    http: input.url,
    https: input.url,
  })[input.protocol];

export async function createSubscription(
  sns: SNSClient,
  topic: Topic,
  input: CreateSubscriptionInput,
) {
  const targetError = subscriptionTargetError(topic, input.protocol, input.queueArn);
  if (targetError) throw new Error(targetError);
  const filterPolicy = input.filterPolicy.trim();

  return sns.send(
    new SubscribeCommand({
      TopicArn: topic.arn,
      Protocol: input.protocol,
      Endpoint: endpointOf(input),
      ReturnSubscriptionArn: true,
      Attributes: {
        ...(RAW_DELIVERY_PROTOCOLS.includes(input.protocol) &&
          input.rawDelivery && { [SUBSCRIPTION_ATTRIBUTES.rawDelivery]: ATTRIBUTE_TRUE }),
        ...(filterPolicy && {
          [SUBSCRIPTION_ATTRIBUTES.filterPolicy]: filterPolicy,
          [SUBSCRIPTION_ATTRIBUTES.filterScope]: input.filterScope,
        }),
      },
    }),
  );
}

// SNS sets one attribute per call, in object order (scope must come before policy)
export async function setSubscriptionAttributes(
  sns: SNSClient,
  subscription: Subscription,
  attributes: Record<string, string>,
) {
  if (
    SUBSCRIPTION_ATTRIBUTES.rawDelivery in attributes &&
    !RAW_DELIVERY_PROTOCOLS.includes(subscription.protocol)
  )
    throw new Error(RAW_DELIVERY_UNAVAILABLE);

  for (const [name, value] of Object.entries(attributes))
    await sns.send(
      new SetSubscriptionAttributesCommand({
        SubscriptionArn: subscription.arn,
        AttributeName: name,
        AttributeValue: value,
      }),
    );
}

export const deleteSubscriptions = (sns: SNSClient, subscriptions: readonly Subscription[]) =>
  runEach(
    subscriptions,
    (subscription) => subscription.endpoint,
    (subscription) => sns.send(new UnsubscribeCommand({ SubscriptionArn: subscription.arn })),
  );

export const unsubscribe = (sns: SNSClient, subscriptionArn?: string) =>
  sns.send(new UnsubscribeCommand({ SubscriptionArn: subscriptionArn }));
