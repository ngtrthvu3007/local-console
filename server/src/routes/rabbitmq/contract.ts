// RabbitMQ API contract shared with web (imported via @server): types, zod schemas and constants only; no Node imports
import { z } from "zod";

export const RABBIT_ERROR_CODES = {
  brokerNotFound: "BrokerNotFound",
  brokerNotReady: "BrokerNotReady",
  unauthorized: "Unauthorized",
  notFound: "NotFound",
  alreadyExists: "AlreadyExists",
  rabbitError: "RabbitError",
  brokerUnavailable: "BrokerUnavailable",
} as const;

// The default exchange (empty name) has its own name in the management API; web sends it to publish straight to a queue
export const DEFAULT_EXCHANGE = "amq.default";
export const exchangeValue = (name: string) => name || DEFAULT_EXCHANGE;

export const DURABLE_NOTE = "Keeps the queue when the broker restarts.";
export const DEFAULT_EXCHANGE_NOTE =
  "With the default exchange, the routing key is the queue name.";
export const NOT_ROUTED_TEXT =
  "Message published but not routed to any queue. Check the routing key and the exchange's bindings.";
export const PEEK_NOTE =
  "Messages stay in the queue and are marked redelivered. In a quorum queue each peek counts as a delivery: past its delivery limit RabbitMQ drops or dead-letters the message.";
export const MESSAGE_COUNT_NOTE = "RabbitMQ updates message counts about every 5 seconds.";

export interface Queue {
  name: string;
  // classic, quorum, stream
  type: string;
  durable: boolean;
  // null for a new queue: RabbitMQ has no stats yet (they lag about 5 seconds)
  messages: number | null;
}

export interface Exchange {
  // "" is the default exchange
  name: string;
  type: string;
  durable: boolean;
}

export const PEEK_COUNT = { default: 10, min: 1, max: 50 };

export const createQueueInputSchema = z.object({ durable: z.boolean() });
export type CreateQueueInput = z.infer<typeof createQueueInputSchema>;

export const publishInputSchema = z.object({ routingKey: z.string(), payload: z.string() });
export type PublishInput = z.infer<typeof publishInputSchema>;

export const peekInputSchema = z.object({
  count: z.number().int().min(PEEK_COUNT.min).max(PEEK_COUNT.max),
});

export interface PublishResult {
  routed: boolean;
}

export interface PeekedMessage {
  payload: string;
  truncated: boolean;
  // "string" or "base64" (binary payload)
  payloadEncoding: string;
  routingKey: string;
  exchange: string;
  redelivered: boolean;
  properties: Record<string, unknown>;
}
