import { fillPath, servicePath } from "#shared/utils/paths.ts";

export const SNS_SERVICE_ID = "sns";

export const TOPIC_TABS = { subscriptions: "subscriptions", details: "details" } as const;

export const SEARCH_PARAMS = { phone: "phone" } as const;

export const SNS_ROUTE_PATTERNS = {
  topics: "topics",
  createTopic: "topics/create",
  topic: "topics/:topic",
  sms: "sms",
} as const;

const fullPath = servicePath(SNS_SERVICE_ID);

export const snsRoutes = {
  topics: fullPath(SNS_ROUTE_PATTERNS.topics),
  createTopic: fullPath(SNS_ROUTE_PATTERNS.createTopic),
  sms: fullPath(SNS_ROUTE_PATTERNS.sms),
  topic: (topic: string) => fillPath(fullPath(SNS_ROUTE_PATTERNS.topic), { topic }),
};
