import type { Subscription as SnsSubscription } from "@aws-sdk/client-sns";
import { z } from "zod";
import { lastArnPart } from "#shared/utils/arn.ts";
import { FLOCI_ACCOUNT_ID } from "#shared/constants.ts";
import { ATTRIBUTE_TRUE } from "#services/sqs/constants.ts";
import {
  type AttributeDataType,
  DEFAULT_FILTER_SCOPE,
  FIFO_QUEUE_NEEDS_FIFO_TOPIC,
  FIFO_SUFFIX,
  FIFO_TOPIC_SQS_ONLY,
  FILTER_SCOPE_NEEDS_POLICY,
  PROTOCOLS,
  SQS_PROTOCOL,
  SUBSCRIPTION_ATTRIBUTES,
  TOPIC_TYPES,
  type FilterScope,
  type Protocol,
} from "./constants.ts";
import { filterPolicyAttributes } from "./filterPolicy.ts";

export type Attributes = Record<string, string | undefined>;

export interface Topic {
  name: string;
  arn: string;
  fifo: boolean;
  contentBasedDedup: boolean;
  subscriptions: number;
  kmsKeyId?: string;
}

export interface Subscription {
  arn: string;
  topicArn: string;
  protocol: string;
  endpoint: string;
  pending: boolean;
  rawDelivery: boolean;
  filterPolicy?: string;
  filterScope: FilterScope;
  deadLetterArn?: string;
}

// Topics have no URL like queues: the ARN is built from region, Floci's account and name
export const topicArn = (region: string, name: string) =>
  `arn:aws:sns:${region}:${FLOCI_ACCOUNT_ID}:${name}`;

const numberOf = (value?: string) => Number(value ?? 0);

export function toTopic(arn: string, attributes: Attributes): Topic {
  return {
    name: lastArnPart(arn),
    arn,
    fifo: attributes.FifoTopic === ATTRIBUTE_TRUE,
    contentBasedDedup: attributes.ContentBasedDeduplication === ATTRIBUTE_TRUE,
    subscriptions:
      numberOf(attributes.SubscriptionsConfirmed) + numberOf(attributes.SubscriptionsPending),
    kmsKeyId: attributes.KmsMasterKeyId,
  };
}

const redrivePolicySchema = z.object({ deadLetterTargetArn: z.string().min(1) });

function deadLetterArnOf(text?: string): string | undefined {
  if (!text) return undefined;
  try {
    return redrivePolicySchema.safeParse(JSON.parse(text)).data?.deadLetterTargetArn;
  } catch {
    return undefined;
  }
}

export function toSubscription(listed: SnsSubscription, attributes: Attributes): Subscription {
  return {
    arn: listed.SubscriptionArn ?? "",
    topicArn: listed.TopicArn ?? "",
    protocol: listed.Protocol ?? "",
    endpoint: listed.Endpoint ?? "",
    pending: attributes[SUBSCRIPTION_ATTRIBUTES.pending] === ATTRIBUTE_TRUE,
    rawDelivery: attributes[SUBSCRIPTION_ATTRIBUTES.rawDelivery] === ATTRIBUTE_TRUE,
    filterPolicy: attributes[SUBSCRIPTION_ATTRIBUTES.filterPolicy] || undefined,
    filterScope:
      (attributes[SUBSCRIPTION_ATTRIBUTES.filterScope] as FilterScope | undefined) ??
      DEFAULT_FILTER_SCOPE,
    deadLetterArn: deadLetterArnOf(attributes[SUBSCRIPTION_ATTRIBUTES.redrivePolicy]),
  };
}

export const topicTypeLabel = (topic: Topic) => TOPIC_TYPES[topic.fifo ? "fifo" : "standard"];

export const protocolLabel = (protocol: string) =>
  PROTOCOLS[protocol as Protocol] ?? protocol.toUpperCase();

export function subscriptionTargetError(
  topic: Pick<Topic, "fifo">,
  protocol: Protocol,
  queueArn: string,
) {
  if (topic.fifo && protocol !== SQS_PROTOCOL) return FIFO_TOPIC_SQS_ONLY;
  if (!topic.fifo && protocol === SQS_PROTOCOL && queueArn.endsWith(FIFO_SUFFIX))
    return FIFO_QUEUE_NEEDS_FIFO_TOPIC;
}

export function subscriptionChanges(
  {
    filterPolicy,
    filterScope,
    rawDelivery,
  }: Partial<Pick<Subscription, "filterPolicy" | "filterScope" | "rawDelivery">>,
  current: Subscription,
): Record<string, string> {
  const policy = filterPolicy ?? current.filterPolicy ?? "";
  const hasPolicy = Boolean(policy.trim());
  if (!hasPolicy && filterScope !== undefined && filterScope !== DEFAULT_FILTER_SCOPE)
    throw new Error(FILTER_SCOPE_NEEDS_POLICY);
  const filterSent = filterPolicy !== undefined || (hasPolicy && filterScope !== undefined);

  return {
    ...(filterSent &&
      filterPolicyAttributes({
        filterPolicy: policy,
        filterScope: filterScope ?? current.filterScope,
      })),
    ...(rawDelivery !== undefined && {
      [SUBSCRIPTION_ATTRIBUTES.rawDelivery]: String(rawDelivery),
    }),
  };
}

export interface MessageAttribute {
  name: string;
  type: AttributeDataType;
  value: string;
}

export const messageAttributesOf = (attributes: readonly MessageAttribute[] = []) =>
  attributes.length
    ? Object.fromEntries(
        attributes.map(({ name, type, value }) => [name, { DataType: type, StringValue: value }]),
      )
    : undefined;
