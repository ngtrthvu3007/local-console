import { MILLISECONDS_PER_SECOND, SECONDS_PER_DAY, SECONDS_PER_HOUR } from "#shared/constants.ts";

export const QUEUE_NAME_MAX_LENGTH = 80;
export const queueExistsMessage = (name: string) => `A queue named ${name} already exists.`;
export { FIFO_SUFFIX } from "#shared/constants.ts";

export const QUEUE_TYPES = { standard: "Standard", fifo: "FIFO" } as const;
export type QueueType = keyof typeof QUEUE_TYPES;

export const ATTRIBUTE_TRUE = "true";
export const ALL_ATTRIBUTES = "All";

export const SETTING_LIMITS = {
  visibilityTimeout: { min: 0, max: 12 * SECONDS_PER_HOUR },
  delay: { min: 0, max: 900 },
  retention: { min: 60, max: 14 * SECONDS_PER_DAY },
  maxMessageSizeKiB: { min: 1, max: 1024 },
  receiveWait: { min: 0, max: 20 },
} as const;
export const MAX_RECEIVE_COUNT = { min: 1, max: 1000, default: 3 } as const;

// Consumer-style poll: up to 10 messages (ReceiveMessage limit), 5 second long polling
export const POLL_MAX_MESSAGES = 10;
export const POLL_WAIT_SECONDS = 5;

export const AUTO_REFRESH_INTERVAL_MS = 5 * MILLISECONDS_PER_SECOND;

// Floci-only endpoint, not on AWS: view messages without consuming them
export const PEEK_QUEUE_URL_PARAM = "QueueUrl";
export const SIGNING_SERVICE = "sqs";

export const MESSAGE_ID_PREVIEW_LENGTH = 8;
export const BODY_PREVIEW_LENGTH = 80;

export const MESSAGE_ATTRIBUTES = {
  sent: "SentTimestamp",
  receiveCount: "ApproximateReceiveCount",
} as const;

export const QUEUE_ENCRYPTION = { sseSqs: "sse-sqs", sseKms: "sse-kms" } as const;
export type QueueEncryption = (typeof QUEUE_ENCRYPTION)[keyof typeof QUEUE_ENCRYPTION];
export const SQS_KEY_SERVICE = "sqs";
