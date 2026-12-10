import { MILLISECONDS_PER_SECOND } from "#shared/constants.ts";

export const TOPIC_NAME_MAX_LENGTH = 256;
export const topicExistsMessage = (name: string) => `A topic named ${name} already exists.`;
export { FIFO_SUFFIX } from "#shared/constants.ts";

export const TOPIC_TYPES = { standard: "Standard", fifo: "FIFO" } as const;
export type TopicType = keyof typeof TOPIC_TYPES;

export const PROTOCOLS = {
  sqs: "Amazon SQS",
  lambda: "AWS Lambda",
  http: "HTTP",
  https: "HTTPS",
} as const;

export type Protocol = keyof typeof PROTOCOLS;
// readonly string[]: subscriptions created outside the console may use other protocols (email, sms…)
export const HTTP_PROTOCOLS: readonly string[] = ["http", "https"];
export const RAW_DELIVERY_PROTOCOLS: readonly string[] = ["sqs", "http", "https"];
export const SQS_PROTOCOL: Protocol = "sqs";

export const FIFO_TOPIC_SQS_ONLY = "FIFO topics deliver only to SQS queues";
export const FIFO_QUEUE_NEEDS_FIFO_TOPIC = "Only FIFO topics can deliver to FIFO queues";
export const RAW_DELIVERY_UNAVAILABLE =
  "Raw message delivery works only for SQS and HTTP(S) subscriptions.";
export const FILTER_SCOPE_NEEDS_POLICY = "A filter scope needs a filter policy.";

export const FILTER_SCOPES = {
  MessageAttributes: "Message attributes",
  MessageBody: "Message body",
} as const;

export type FilterScope = keyof typeof FILTER_SCOPES;
export const DEFAULT_FILTER_SCOPE: FilterScope = "MessageAttributes";

export const SUBSCRIPTION_ATTRIBUTES = {
  rawDelivery: "RawMessageDelivery",
  filterPolicy: "FilterPolicy",
  filterScope: "FilterPolicyScope",
  pending: "PendingConfirmation",
} as const;

// Publish message attributes: String and Number only (SNS allows up to 10)
export const ATTRIBUTE_DATA_TYPES = ["String", "Number"] as const;
export type AttributeDataType = (typeof ATTRIBUTE_DATA_TYPES)[number];
export const MAX_MESSAGE_ATTRIBUTES = 10;

// Floci's SMS inbox is shared across regions
export const SMS_REFRESH_INTERVAL_MS = 5 * MILLISECONDS_PER_SECOND;
export const SMS_TYPE_ATTRIBUTE = "AWS.SNS.SMS.SMSType";
export const SMS_TYPES = ["Transactional", "Promotional"] as const;
export type SmsType = (typeof SMS_TYPES)[number];
export const DEFAULT_SMS_TYPE: SmsType = "Transactional";
// E.164: +, first digit not 0, up to 15 digits
export const PHONE_NUMBER_PATTERN = /^\+[1-9]\d{1,14}$/;
export const PHONE_NUMBER_EXAMPLE = "+84900000111";
export const SMS_NUMBER_NOTE =
  "Floci doesn't send real SMS. Use an E.164 number such as +15555550100.";
export const VIETNAM_MOBILE_NUMBER_PATTERN = /^\+84(\d{3})(\d{3})(\d{3})$/;
export const VIETNAM_MOBILE_NUMBER_FORMAT = "+84 $1 $2 $3";

export const FILTER_SUMMARY_MAX_LENGTH = 40;
export const ENDPOINT_PREVIEW_LENGTH = 48;

// Floci can only reach hosts from inside its container; localhost is Floci itself
export const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"] as const;
export const HOST_FROM_CONTAINER = "host.docker.internal";
export const LOCAL_URL_WARNING = `From the Floci container, this URL points at Floci, not at your machine. Use ${HOST_FROM_CONTAINER} instead.`;

// localhost URLs called from inside the Floci container hit Floci itself (SNS HTTP, Cognito OIDC IdP)
export function isLocalUrl(text: string): boolean {
  try {
    return LOCAL_HOSTS.some((host) => host === new URL(text).hostname);
  } catch {
    return false;
  }
}

export const SNS_KEY_SERVICE = "sns";
