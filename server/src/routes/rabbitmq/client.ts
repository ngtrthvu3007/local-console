import { DescribeBrokerCommand, type MqClient } from "@aws-sdk/client-mq";
import { BROKER_RUNNING } from "@localconsole/core/mq";
import {
  HTTP_BAD_GATEWAY,
  HTTP_BAD_REQUEST,
  HTTP_CONFLICT,
  HTTP_NOT_FOUND,
  HTTP_UNAUTHORIZED,
} from "../../constants.ts";
import { reachableHost } from "../../flociHost.ts";
import { HttpError } from "../../middleware/error.ts";
import {
  RABBIT_ERROR_CODES,
  type CreateQueueInput,
  type Exchange,
  type PeekedMessage,
  type PublishInput,
  type PublishResult,
  type Queue,
} from "./contract.ts";

const REQUEST_TIMEOUT_MS = 5000;
const NOT_FOUND_EXCEPTION = "NotFoundException";
// Amazon MQ uses the default vhost "/"; the management API needs it encoded as %2F
const VHOST = encodeURIComponent("/");
const QUEUE_COLUMNS = "name,type,durable,messages";
const EXCHANGE_COLUMNS = "name,type,durable,internal";
// Peek: get then requeue. Every ack mode that requeues counts as a delivery in a quorum queue
const PEEK_ACK_MODE = "ack_requeue_true";
const PEEK_ENCODING = "auto";
const PEEK_TRUNCATE_BYTES = 50_000;
// Floci restarts brokers with itself (restart, version change): transient messages would be lost
const PERSISTENT_DELIVERY_MODE = 2;

interface RabbitError {
  reason?: string;
}

interface RawMessage {
  payload: string;
  payload_bytes: number;
  payload_encoding: string;
  routing_key: string;
  exchange: string;
  redelivered: boolean;
  properties: Record<string, unknown>;
}

export function createRabbitConnector(mq: MqClient, flociUrl: string) {
  // The browser only sends a broker ID; the address is always looked up from Floci, never taken from the client
  async function managementUrl(broker: string): Promise<string> {
    let description;
    try {
      description = await mq.send(new DescribeBrokerCommand({ BrokerId: broker }));
    } catch (error) {
      if ((error as Error).name === NOT_FOUND_EXCEPTION) {
        throw new HttpError(
          HTTP_NOT_FOUND,
          RABBIT_ERROR_CODES.brokerNotFound,
          `Broker ${broker} not found`,
        );
      }
      throw error;
    }
    const consoleUrl = description.BrokerInstances?.[0]?.ConsoleURL;
    if (description.BrokerState !== BROKER_RUNNING || !consoleUrl) {
      throw new HttpError(
        HTTP_CONFLICT,
        RABBIT_ERROR_CODES.brokerNotReady,
        `Broker ${broker} is not running. A new broker needs a few seconds to start.`,
      );
    }
    const url = new URL(consoleUrl);
    url.hostname = reachableHost(url.hostname, flociUrl);
    return url.origin;
  }

  // Calls the RabbitMQ management API with the user/pass the browser sends; the backend doesn't store them
  return (broker: string, authorization: string): Rabbit =>
    async function callRabbit<T>(
      path: string,
      init: { method?: string; body?: unknown } = {},
    ): Promise<T> {
      const base = await managementUrl(broker);
      let response: Response;
      try {
        response = await fetch(`${base}/api${path}`, {
          method: init.method,
          headers: { authorization, "content-type": "application/json" },
          body: init.body === undefined ? undefined : JSON.stringify(init.body),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
      } catch (error) {
        throw new HttpError(
          HTTP_BAD_GATEWAY,
          RABBIT_ERROR_CODES.brokerUnavailable,
          `Can't reach broker ${broker}: ${(error as Error).message}`,
        );
      }
      if (response.ok) {
        // Create/delete return 201/204 with an empty body
        const text = await response.text();
        return (text ? JSON.parse(text) : undefined) as T;
      }
      const reason = ((await response.json().catch(() => ({}))) as RabbitError).reason;
      if (response.status === HTTP_UNAUTHORIZED) {
        throw new HttpError(
          HTTP_UNAUTHORIZED,
          RABBIT_ERROR_CODES.unauthorized,
          "Wrong username or password",
        );
      }
      if (response.status === HTTP_NOT_FOUND) {
        throw new HttpError(
          HTTP_NOT_FOUND,
          RABBIT_ERROR_CODES.notFound,
          "The queue or exchange doesn't exist",
        );
      }
      throw new HttpError(
        HTTP_BAD_REQUEST,
        RABBIT_ERROR_CODES.rabbitError,
        reason ?? `HTTP ${response.status}`,
      );
    };
}

export type CallRabbit = ReturnType<typeof createRabbitConnector>;

export type Rabbit = <T>(path: string, init?: { method?: string; body?: unknown }) => Promise<T>;

const queuePath = (name: string) => `/queues/${VHOST}/${encodeURIComponent(name)}`;
const exchangePath = (name: string) => `/exchanges/${VHOST}/${encodeURIComponent(name)}`;

export async function listQueues(rabbit: Rabbit): Promise<Queue[]> {
  const queues = await rabbit<(Omit<Queue, "messages"> & { messages?: number })[]>(
    `/queues/${VHOST}?columns=${QUEUE_COLUMNS}`,
  );
  // A new queue has no stats yet, so RabbitMQ omits messages
  return queues.map((queue) => ({ ...queue, messages: queue.messages ?? null }));
}

export async function listExchanges(rabbit: Rabbit): Promise<Exchange[]> {
  const exchanges = await rabbit<(Exchange & { internal: boolean })[]>(
    `/exchanges/${VHOST}?columns=${EXCHANGE_COLUMNS}`,
  );
  // Internal exchanges (amq.rabbitmq.trace) can't be published to
  return exchanges
    .filter((exchange) => !exchange.internal)
    .map(({ name, type, durable }) => ({ name, type, durable }));
}

export async function createQueue(rabbit: Rabbit, name: string, input: CreateQueueInput) {
  // RabbitMQ doesn't error on a duplicate create with the same config, so check first
  const exists = await rabbit(queuePath(name)).then(
    () => true,
    (error: unknown) => {
      if ((error as HttpError).code === RABBIT_ERROR_CODES.notFound) return false;
      throw error;
    },
  );
  if (exists) {
    throw new HttpError(
      HTTP_CONFLICT,
      RABBIT_ERROR_CODES.alreadyExists,
      "A queue with this name already exists",
    );
  }
  await rabbit(queuePath(name), {
    method: "PUT",
    body: { durable: input.durable, auto_delete: false, arguments: {} },
  });
}

export const deleteQueue = (rabbit: Rabbit, name: string) =>
  rabbit(queuePath(name), { method: "DELETE" });

export const purgeQueue = (rabbit: Rabbit, name: string) =>
  rabbit(`${queuePath(name)}/contents`, { method: "DELETE" });

export const publish = (rabbit: Rabbit, exchange: string, input: PublishInput) =>
  rabbit<PublishResult>(`${exchangePath(exchange)}/publish`, {
    method: "POST",
    body: {
      properties: { delivery_mode: PERSISTENT_DELIVERY_MODE },
      routing_key: input.routingKey,
      payload: input.payload,
      payload_encoding: "string",
    },
  });

export async function peek(rabbit: Rabbit, name: string, count: number): Promise<PeekedMessage[]> {
  const messages = await rabbit<RawMessage[]>(`${queuePath(name)}/get`, {
    method: "POST",
    body: {
      count,
      ackmode: PEEK_ACK_MODE,
      encoding: PEEK_ENCODING,
      truncate: PEEK_TRUNCATE_BYTES,
    },
  });
  return messages.map((message) => ({
    payload: message.payload,
    truncated: message.payload_bytes > PEEK_TRUNCATE_BYTES,
    payloadEncoding: message.payload_encoding,
    routingKey: message.routing_key,
    exchange: message.exchange,
    redelivered: message.redelivered,
    // With no properties, RabbitMQ returns an empty array instead of an object
    properties: Array.isArray(message.properties) ? {} : message.properties,
  }));
}
