import type { MqClient } from "@aws-sdk/client-mq";
import { bindClient } from "#shared/utils/bindClient.ts";
import {
  createBroker,
  deleteBrokers,
  getBroker,
  listBrokers,
  rebootBroker,
} from "./operations/brokers.ts";

// Chỉ phần AWS (broker). Dữ liệu RabbitMQ đi qua API của console server (server/src/routes/rabbitmq)
export const createMqService = (mq: MqClient) =>
  bindClient(mq, { listBrokers, getBroker, createBroker, deleteBrokers, rebootBroker });
