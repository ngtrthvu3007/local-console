import type { SNSClient } from "@aws-sdk/client-sns";
import { bindClient } from "#shared/utils/bindClient.ts";
import { clearSms, listSms, publishSms } from "./operations/sms.ts";
import {
  createSubscription,
  deleteSubscriptions,
  getSubscription,
  listSubscriptions,
  listSubscriptionsOfEndpoint,
  setSubscriptionAttributes,
  unsubscribe,
} from "./operations/subscriptions.ts";
import {
  createTopic,
  deleteTopics,
  getTopic,
  listTopics,
  publish,
  topicExists,
} from "./operations/topics.ts";
import { topicArn } from "./topics.ts";

interface SnsDeps {
  flociUrl: string;
  region: string; // topic ARNs are built from region + Floci's account
}

export const createSnsService = (sns: SNSClient, deps: SnsDeps) => ({
  ...bindClient(sns, {
    listTopics,
    topicExists,
    createTopic,
    deleteTopics,
    publish,
    listSubscriptions,
    listSubscriptionsOfEndpoint,
    createSubscription,
    getSubscription,
    setSubscriptionAttributes,
    deleteSubscriptions,
    unsubscribe,
    publishSms,
  }),
  getTopic: (name: string) => getTopic(sns, topicArn(deps.region, name)),
  listSms: () => listSms(deps.flociUrl, deps.region),
  clearSms: () => clearSms(deps.flociUrl),
});

export type SnsService = ReturnType<typeof createSnsService>;
