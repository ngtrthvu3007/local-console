import type { MqClient } from "@aws-sdk/client-mq";
import { bindClient } from "#shared/utils/bindClient.ts";
import {
  createBroker,
  deleteBrokers,
  getBroker,
  listBrokers,
  rebootBroker,
} from "./operations/brokers.ts";

// AWS side only (brokers). RabbitMQ data goes through the console server API (server/src/routes/rabbitmq)
export const createMqService = (mq: MqClient) =>
  bindClient(mq, { listBrokers, getBroker, createBroker, deleteBrokers, rebootBroker });
