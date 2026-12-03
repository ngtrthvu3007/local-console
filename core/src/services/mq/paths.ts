import { fillPath, servicePath } from "#shared/utils/paths.ts";

export const MQ_SERVICE_ID = "mq";

export const BROKER_TABS = {
  queues: "queues",
  exchanges: "exchanges",
  details: "details",
} as const;

export const MQ_ROUTE_PATTERNS = {
  brokers: "brokers",
  createBroker: "brokers/create",
  broker: "brokers/:broker",
} as const;

const fullPath = servicePath(MQ_SERVICE_ID);

export const mqRoutes = {
  brokers: fullPath(MQ_ROUTE_PATTERNS.brokers),
  createBroker: fullPath(MQ_ROUTE_PATTERNS.createBroker),
  broker: (broker: string) => fillPath(fullPath(MQ_ROUTE_PATTERNS.broker), { broker }),
};
