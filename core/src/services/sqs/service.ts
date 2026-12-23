import type { SQSClient } from "@aws-sdk/client-sqs";
import type { QueueTriggerInput } from "#services/lambda/operations/mappings.ts";
import type { LambdaService } from "#services/lambda/service.ts";
import { bindClient } from "#shared/utils/bindClient.ts";
import {
  deleteMessages,
  listMoveTasks,
  pollMessages,
  purgeQueue,
  sendMessage,
  startRedrive,
} from "./operations/messages.ts";
import {
  createQueue,
  deleteQueues,
  getQueue,
  isDeadLetterQueue,
  listDeadLetterSources,
  listQueues,
  queueExists,
  updateRedrivePolicy,
  updateSettings,
} from "./operations/queues.ts";
import { peekMessages } from "./peek.ts";
import type { Queue } from "./queues.ts";

interface SqsDeps {
  lambda: LambdaService;
  flociUrl: string;
  // Floci finds the queue by the region in the peek endpoint's header
  region: string;
}

export type AddQueueTriggerInput = Omit<QueueTriggerInput, "queueArn">;

export const createSqsService = (sqs: SQSClient, deps: SqsDeps) => ({
  ...bindClient(sqs, {
    listQueues,
    queueExists,
    getQueue,
    listDeadLetterSources,
    createQueue,
    deleteQueues,
    updateSettings,
    updateRedrivePolicy,
    pollMessages,
    deleteMessages,
    sendMessage,
    purgeQueue,
    startRedrive,
    listMoveTasks,
  }),
  peekMessages: (queue: Queue) => peekMessages(deps.flociUrl, queue.url, deps.region),
  listTriggers: (queue: Queue) => deps.lambda.listMappings({ sourceArn: queue.arn }),
  addTrigger: (queue: Queue, input: AddQueueTriggerInput) =>
    deps.lambda.createQueueTrigger({ ...input, queueArn: queue.arn }),
  listQueueLinks: async (queues: readonly Queue[]) => {
    const checks = await Promise.all(
      queues.map(async (queue) => {
        const [triggered, deadLetter] = await Promise.all([
          deps.lambda.hasMappings(queue.arn),
          isDeadLetterQueue(sqs, queue),
        ]);

        return { name: queue.name, triggered, deadLetter };
      }),
    );

    return {
      withTriggers: checks.filter((check) => check.triggered).map((check) => check.name),
      deadLetterQueues: checks.filter((check) => check.deadLetter).map((check) => check.name),
    };
  },
});

export type SqsService = ReturnType<typeof createSqsService>;
