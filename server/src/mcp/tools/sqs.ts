import type { Message } from "@aws-sdk/client-sqs";
import type { EventSourceMappingConfiguration } from "@aws-sdk/client-lambda";
import { z } from "zod";
import {
  CREATE_QUEUE_DEFAULTS,
  createQueueSchema,
  deadLetterSchema,
  kiBToBytes,
  MAX_RECEIVE_COUNT,
  MESSAGE_ATTRIBUTES,
  messageAttributeText,
  QUEUE_TABS,
  QUEUE_TRIGGER_DEFAULTS,
  queueSettingsSchema,
  queueTriggerSchema,
  type QueueTab,
  receiveCountOf,
  sendMessageSchema,
  SQS_SERVICE_ID,
  sqsRoutes,
} from "@localconsole/core/sqs";
import { functionNameOfMapping } from "@localconsole/core/lambda";
import { APP_DATA_WARNING, LIST_METHOD, MAPPING_PREFIX } from "../constants.ts";
import {
  epochMsToIso,
  formInput,
  pageShape,
  renamedFormInput,
  required,
  requiredUnlessList,
  withAliases,
} from "../input.ts";
import { bulkResult, ok, page, truncateText } from "../result.ts";
import {
  CREATES,
  defineTool,
  DESTROYS,
  READ_ONLY,
  UPDATES,
  type ToolContext,
  type ToolGroup,
} from "../tool.ts";

const QUEUE_ALIASES = { name: "queue" };
const QUEUE_EXISTS_MESSAGE = "already exists; its settings were not changed.";

const queueName = z.string().trim().min(1, "Enter a queue name.");
const byQueue = z.object({ queue: queueName });

const queueUrl = ({ consoleUrl }: ToolContext, name: string, tab?: QueueTab) =>
  consoleUrl(sqsRoutes.queue(name, tab));

const mappingId = (uuid?: string) => `${MAPPING_PREFIX}${uuid}`;

// Long bodies are cut at MCP_MAX_TEXT_CHARS, with truncated so the agent knows to open the console for the rest
const messageView = (message: Message, withReceiptHandle: boolean) => {
  const { text, truncated } = truncateText(message.Body ?? "");
  const sent = message.Attributes?.[MESSAGE_ATTRIBUTES.sent];
  const attributes = Object.fromEntries(
    Object.entries(message.MessageAttributes ?? {}).map(([key, value]) => [
      key,
      messageAttributeText(value),
    ]),
  );

  return {
    messageId: message.MessageId,
    body: text,
    ...(truncated && { truncated }),
    ...(withReceiptHandle && { receiptHandle: message.ReceiptHandle }),
    ...(Object.keys(attributes).length && { attributes }),
    receiveCount: receiveCountOf(message),
    ...(sent && { sentAt: epochMsToIso(Number(sent)) }),
  };
};

const triggerView = (mapping: EventSourceMappingConfiguration) => ({
  id: mappingId(mapping.UUID),
  function: functionNameOfMapping(mapping),
  state: mapping.State,
  batchSize: mapping.BatchSize,
});

const readQueue = defineTool({
  name: "sqs_read_queue",
  description:
    "Reads SQS queues. method list: queues with message counts and settings; get: one queue; dlq_sources: queues that use it as dead-letter queue; triggers: Lambda functions it triggers.",
  inputSchema: withAliases(
    z
      .object({
        method: z.enum([LIST_METHOD, "get", "dlq_sources", "triggers"]),
        queue: z.string().trim().optional().describe("Queue name. Required unless method is list."),
        ...pageShape,
      })
      .superRefine(requiredUnlessList("queue")),
    QUEUE_ALIASES,
  ),
  annotations: READ_ONLY,
  handler: async ({ method, queue: name, limit, nextToken }, context) => {
    const { sqs } = context.services;
    if (method === LIST_METHOD)
      return ok(
        page(await sqs.listQueues(), limit, nextToken),
        context.consoleUrl(sqsRoutes.queues),
      );

    const queue = await sqs.getQueue(required(name, "queue"));
    if (method === "get") return ok(queue, queueUrl(context, queue.name));
    if (method === "dlq_sources")
      return ok({ sources: await sqs.listDeadLetterSources(queue) }, queueUrl(context, queue.name));

    return ok(
      { triggers: (await sqs.listTriggers(queue)).map(triggerView) },
      queueUrl(context, queue.name, QUEUE_TABS.triggers),
    );
  },
});

const peekMessage = defineTool({
  name: "sqs_peek_message",
  description: `Lists the messages in an SQS queue, including in-flight ones, without receiving them (visibility and receive count stay the same). ${APP_DATA_WARNING}`,
  inputSchema: byQueue.extend(pageShape),
  annotations: READ_ONLY,
  handler: async ({ queue, limit, nextToken }, context) => {
    const { sqs } = context.services;
    const target = await sqs.getQueue(queue);
    const { items, ...rest } = page(await sqs.peekMessages(target), limit, nextToken);

    return ok(
      {
        ...rest,
        items: items.map((message) => messageView(message, false)),
      },
      queueUrl(context, target.name),
    );
  },
});

const createQueue = defineTool({
  name: "sqs_create_queue",
  description:
    "Creates an SQS queue. A FIFO queue name must end with .fifo. A queue with that name is not changed: created is false and the existing queue comes back.",
  inputSchema: withAliases(
    renamedFormInput(
      createQueueSchema,
      CREATE_QUEUE_DEFAULTS,
      {},
      {
        name: { to: "queue", describe: "Queue name." },
      },
    ),
    QUEUE_ALIASES,
  ),
  annotations: CREATES,
  handler: async (input, context) => {
    const { sqs } = context.services;
    const created = !(await sqs.queueExists(input.name));
    if (created) await sqs.createQueue(input);

    return ok(
      {
        ...(await sqs.getQueue(input.name)),
        created,
        ...(!created && { message: `Queue ${input.name} ${QUEUE_EXISTS_MESSAGE}` }),
      },
      queueUrl(context, input.name),
    );
  },
});

const updateQueue = defineTool({
  name: "sqs_update_queue",
  description:
    "Changes the settings and / or dead-letter queue of an SQS queue. Settings not sent keep their value. deadLetter.enabled false turns the dead-letter queue off. maxMessageSizeKiB is in KiB; sqs_read_queue returns maxMessageSize in bytes.",
  inputSchema: withAliases(
    z
      .object({
        queue: queueName,
        settings: queueSettingsSchema.partial().optional(),
        deadLetter: formInput(
          deadLetterSchema,
          { deadLetterTargetArn: "", maxReceiveCount: String(MAX_RECEIVE_COUNT.default) },
          {},
        )
          .optional()
          .describe("deadLetterTargetArn is the ARN of a queue of the same type."),
      })
      .refine((input) => input.settings || input.deadLetter, "Send settings, deadLetter or both."),
    QUEUE_ALIASES,
  ),
  annotations: UPDATES,
  handler: async ({ queue: name, settings, deadLetter }, context) => {
    const { sqs } = context.services;
    const queue = await sqs.getQueue(name);

    if (settings) {
      const { maxMessageSizeKiB, ...changes } = settings;
      await sqs.updateSettings(queue, {
        ...queue.settings,
        ...changes,
        ...(maxMessageSizeKiB !== undefined && { maxMessageSize: kiBToBytes(maxMessageSizeKiB) }),
      });
    }

    // Same as the UI modal: DLQ off = send no policy
    if (deadLetter)
      await sqs.updateRedrivePolicy(
        queue,
        deadLetter.enabled
          ? {
              deadLetterTargetArn: deadLetter.deadLetterTargetArn,
              maxReceiveCount: Number(deadLetter.maxReceiveCount),
            }
          : undefined,
      );

    return ok(await sqs.getQueue(name), queueUrl(context, name, QUEUE_TABS.settings));
  },
});

const deleteQueue = defineTool({
  name: "sqs_delete_queue",
  description: "Deletes SQS queues and every message in them.",
  inputSchema: withAliases(z.object({ queues: z.array(queueName).min(1) }), { names: "queues" }),
  annotations: DESTROYS,
  handler: async ({ queues: names }, context) => {
    const { sqs } = context.services;
    const queues = await Promise.all(names.map(sqs.getQueue));
    return bulkResult(await sqs.deleteQueues(queues), context.consoleUrl(sqsRoutes.queues));
  },
});

const sendMessage = defineTool({
  name: "sqs_send_message",
  description:
    "Sends a message to an SQS queue. A FIFO queue needs groupId, and dedupId unless content-based deduplication is on.",
  inputSchema: byQueue.extend({
    body: z.string(),
    groupId: z.string().default(""),
    dedupId: z.string().default(""),
  }),
  annotations: CREATES,
  handler: async ({ queue, ...message }, context) => {
    const { sqs } = context.services;
    const target = await sqs.getQueue(queue);
    // Form rules depend on the queue (FIFO, max size), so validate after reading the queue
    const values = sendMessageSchema({
      fifo: target.fifo,
      contentBasedDedup: target.settings.contentBasedDedup,
      maxMessageSize: target.settings.maxMessageSize,
    }).parse(message);
    const { MessageId } = await sqs.sendMessage(target, values);

    return ok({ messageId: MessageId }, queueUrl(context, target.name));
  },
});

const pollMessage = defineTool({
  name: "sqs_poll_message",
  description: `Receives up to 10 messages as a consumer would (waits up to 5 s): they turn invisible for the visibility timeout and their receive count goes up. Returns the receiptHandle sqs_delete_message needs. To look without receiving, use sqs_peek_message. ${APP_DATA_WARNING}`,
  inputSchema: byQueue,
  annotations: CREATES,
  handler: async ({ queue }, context) => {
    const { sqs } = context.services;
    const target = await sqs.getQueue(queue);
    const messages = await sqs.pollMessages(target);

    return ok(
      { messages: messages.map((message) => messageView(message, true)) },
      queueUrl(context, target.name),
    );
  },
});

const deleteMessage = defineTool({
  name: "sqs_delete_message",
  description:
    "Deletes messages received with sqs_poll_message (needs their messageId and receiptHandle).",
  inputSchema: withAliases(
    byQueue.extend({
      messages: z.array(z.object({ messageId: z.string(), receiptHandle: z.string() })).min(1),
    }),
    QUEUE_ALIASES,
    { messages: { MessageId: "messageId", ReceiptHandle: "receiptHandle" } },
  ),
  annotations: DESTROYS,
  handler: async ({ queue, messages }, context) => {
    const { sqs } = context.services;
    const target = await sqs.getQueue(queue);
    const received = messages.map(({ messageId, receiptHandle }) => ({
      MessageId: messageId,
      ReceiptHandle: receiptHandle,
    }));

    return bulkResult(await sqs.deleteMessages(target, received), queueUrl(context, target.name));
  },
});

const purgeQueue = defineTool({
  name: "sqs_purge_queue",
  description: "Deletes every message in an SQS queue; the queue stays.",
  inputSchema: withAliases(z.object({ queue: queueName }), QUEUE_ALIASES),
  annotations: DESTROYS,
  handler: async ({ queue: name }, context) => {
    const { sqs } = context.services;
    await sqs.purgeQueue(await sqs.getQueue(name));
    return ok({ purged: name }, queueUrl(context, name));
  },
});

const startRedrive = defineTool({
  name: "sqs_start_redrive",
  description: "Moves the messages of a dead-letter queue back to the queues they came from.",
  inputSchema: withAliases(z.object({ queue: queueName }), QUEUE_ALIASES),
  annotations: CREATES,
  handler: async ({ queue: name }, context) => {
    const { sqs } = context.services;
    const { TaskHandle } = await sqs.startRedrive(await sqs.getQueue(name));
    return ok({ taskHandle: TaskHandle }, queueUrl(context, name));
  },
});

const addTrigger = defineTool({
  name: "sqs_add_trigger",
  description:
    "Makes a Lambda function run when messages arrive in an SQS queue (an event source mapping).",
  inputSchema: withAliases(
    renamedFormInput(
      queueTriggerSchema,
      QUEUE_TRIGGER_DEFAULTS,
      { queue: queueName },
      {
        functionName: { to: "function" },
      },
    ),
    { functionName: "function" },
  ),
  annotations: CREATES,
  handler: async ({ queue, ...trigger }, context) => {
    const { sqs } = context.services;
    const target = await sqs.getQueue(queue);
    const { UUID } = await sqs.addTrigger(target, trigger);

    return ok({ id: mappingId(UUID) }, queueUrl(context, target.name, QUEUE_TABS.triggers));
  },
});

export const SQS_TOOLS: ToolGroup = {
  id: SQS_SERVICE_ID,
  tools: [
    readQueue,
    peekMessage,
    createQueue,
    updateQueue,
    deleteQueue,
    sendMessage,
    pollMessage,
    deleteMessage,
    purgeQueue,
    startRedrive,
    addTrigger,
  ],
};
