import type { Message } from "@aws-sdk/client-sqs";
import { z } from "zod";
import { numericText } from "@localconsole/core/shared";
import {
  CREATE_QUEUE_DEFAULTS,
  createQueueSchema,
  deadLetterSchema,
  kiBToBytes,
  MAX_RECEIVE_COUNT,
  MESSAGE_ATTRIBUTES,
  messageAttributeText,
  type Queue,
  QUEUE_ENCRYPTION,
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
import { APP_DATA_WARNING, GET_METHOD, LIST_METHOD } from "../constants.ts";
import {
  epochMsToIso,
  messageAttributesInput,
  onlyWith,
  pageShape,
  parseForm,
  refuseFifoFields,
  renamedFormInput,
  required,
  requiredUnlessList,
  withAliases,
} from "../input.ts";
import { checkKmsKey, queueNamed } from "../references.ts";
import { actOnFound, bulkResult, ok, page, truncateText } from "../result.ts";
import { mappingId, refuseUnusedOptions, triggerView } from "../triggers.ts";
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
const FIFO_DELAY_MESSAGE =
  "A FIFO queue has no delay per message: set the delay of the whole queue with sqs_update_queue settings.delay.";
const REDRIVE_METHOD = "redrive";

const queueName = z
  .string()
  .trim()
  .min(1, "Enter a queue name.")
  .describe("Queue name, ARN or URL.");
const byQueue = z.strictObject({ queue: queueName });

const queueUrl = ({ consoleUrl }: ToolContext, name: string, tab?: QueueTab) =>
  consoleUrl(sqsRoutes.queue(name, tab));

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

const readQueue = defineTool({
  name: "sqs_read_queue",
  description:
    "Reads SQS queues. method list: queues with message counts and settings; get: one queue; dlq_sources: queues that use it as dead-letter queue; triggers: Lambda functions it triggers; redrive: progress of the redrives started with sqs_start_redrive.",
  inputSchema: withAliases(
    z
      .strictObject({
        method: z.enum([LIST_METHOD, GET_METHOD, "dlq_sources", "triggers", REDRIVE_METHOD]),
        queue: z
          .string()
          .trim()
          .optional()
          .describe("Queue name, ARN or URL. Required unless method is list."),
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

    const queue = await queueNamed(context.services, required(name, "queue"));
    if (method === GET_METHOD) return ok(queue, queueUrl(context, queue.name));
    if (method === "dlq_sources")
      return ok({ sources: await sqs.listDeadLetterSources(queue) }, queueUrl(context, queue.name));

    if (method === REDRIVE_METHOD)
      return ok({ tasks: await sqs.listMoveTasks(queue) }, queueUrl(context, queue.name));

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
    const target = await queueNamed(context.services, queue);
    const { items, ...rest } = page(await sqs.peekMessages(target), limit, nextToken);

    return ok(
      { ...rest, items: items.map((message) => messageView(message, false)) },
      queueUrl(context, target.name),
    );
  },
});

const createQueue = defineTool({
  name: "sqs_create_queue",
  description:
    "Creates an SQS queue. A FIFO queue name must end with .fifo. For a dead-letter queue, create both queues, then link them with sqs_update_queue deadLetter. A queue with that name is not changed: existed is true and the existing queue comes back.",
  inputSchema: withAliases(
    renamedFormInput(
      createQueueSchema,
      CREATE_QUEUE_DEFAULTS,
      {},
      {
        name: { to: "queue", describe: "Queue name." },
      },
    )
      .superRefine(onlyWith("encryption", { kmsKeyId: [QUEUE_ENCRYPTION.sseKms] }))
      .superRefine(onlyWith("type", { contentBasedDedup: ["fifo"] })),
    QUEUE_ALIASES,
  ),
  annotations: CREATES,
  handler: async (input, context) => {
    const { sqs } = context.services;
    await checkKmsKey(context.services, input.kmsKeyId);
    const existed = await sqs.queueExists(input.name);
    if (!existed) await sqs.createQueue(input);

    return ok(
      {
        ...(await sqs.getQueue(input.name)),
        ...(existed && { existed, message: `Queue ${input.name} ${QUEUE_EXISTS_MESSAGE}` }),
      },
      queueUrl(context, input.name),
    );
  },
});

/** Floci saves any text as the target, then failed messages go nowhere. */
async function deadLetterArn({ services }: ToolContext, { fifo, name }: Queue, ref: string) {
  const target = await queueNamed(services, ref);
  if (target.name === name) throw new Error("A queue can't be its own dead-letter queue.");
  if (target.fifo !== fifo)
    throw new Error(
      `The dead-letter queue must be a ${fifo ? "FIFO queue, like orders.fifo" : "standard queue, like orders"}.`,
    );
  return target.arn;
}

async function redrivePolicyOf(
  context: ToolContext,
  queue: Queue,
  sent: { deadLetterTargetArn?: string; maxReceiveCount?: string },
) {
  const current = queue.redrivePolicy;
  const { deadLetterTargetArn, maxReceiveCount } = parseForm(deadLetterSchema, {
    enabled: true,
    deadLetterTargetArn: sent.deadLetterTargetArn ?? current?.deadLetterTargetArn ?? "",
    maxReceiveCount: String(
      sent.maxReceiveCount ?? current?.maxReceiveCount ?? MAX_RECEIVE_COUNT.default,
    ),
  });

  return {
    deadLetterTargetArn: sent.deadLetterTargetArn
      ? await deadLetterArn(context, queue, deadLetterTargetArn)
      : deadLetterTargetArn,
    maxReceiveCount: Number(maxReceiveCount),
  };
}

const updateQueue = defineTool({
  name: "sqs_update_queue",
  description:
    "Changes the settings and / or dead-letter queue of an SQS queue. Settings not sent keep their value. deadLetter.enabled false turns the dead-letter queue off. maxMessageSizeKiB is in KiB; sqs_read_queue returns maxMessageSize in bytes.",
  inputSchema: withAliases(
    z
      .strictObject({
        queue: queueName,
        settings: queueSettingsSchema.partial().strict().optional(),
        deadLetter: z
          .strictObject({
            enabled: z.boolean().default(true),
            deadLetterTargetArn: z.string().trim().optional(),
            maxReceiveCount: numericText().optional(),
          })
          .optional()
          .describe(
            `deadLetterTargetArn is the name or ARN of a queue of the same type. Fields not sent keep their value; a new one starts at maxReceiveCount ${MAX_RECEIVE_COUNT.default}.`,
          ),
      })
      .refine((input) => input.settings || input.deadLetter, "Send settings, deadLetter or both."),
    QUEUE_ALIASES,
  ),
  annotations: UPDATES,
  handler: async ({ queue: name, settings, deadLetter }, context) => {
    const { sqs } = context.services;
    const queue = await queueNamed(context.services, name);
    const policy = deadLetter?.enabled
      ? await redrivePolicyOf(context, queue, deadLetter)
      : undefined;
    if (settings?.contentBasedDedup !== undefined && !queue.fifo)
      throw new Error("contentBasedDedup is for FIFO queues only.");

    if (settings) {
      const { maxMessageSizeKiB, ...changes } = settings;
      await sqs.updateSettings(queue, {
        ...queue.settings,
        ...changes,
        ...(maxMessageSizeKiB !== undefined && { maxMessageSize: kiBToBytes(maxMessageSizeKiB) }),
      });
    }
    if (deadLetter) await sqs.updateRedrivePolicy(queue, policy);

    return ok(await sqs.getQueue(queue.name), queueUrl(context, queue.name, QUEUE_TABS.settings));
  },
});

const deleteQueue = defineTool({
  name: "sqs_delete_queue",
  description: "Deletes SQS queues and every message in them.",
  inputSchema: withAliases(z.strictObject({ queues: z.array(queueName).min(1) }), {
    names: "queues",
  }),
  annotations: DESTROYS,
  handler: async ({ queues: names }, context) => {
    const { sqs } = context.services;
    const find = (name: string) => queueNamed(context.services, name);

    return bulkResult(
      await actOnFound(names, find, sqs.deleteQueues),
      context.consoleUrl(sqsRoutes.queues),
    );
  },
});

const sendMessage = defineTool({
  name: "sqs_send_message",
  description:
    "Sends a message to an SQS queue. A FIFO queue needs groupId, and dedupId unless content-based deduplication is on. delay hides the message for that many seconds (standard queues only).",
  inputSchema: byQueue.extend({
    body: z.string(),
    groupId: z.string().default(""),
    dedupId: z.string().default(""),
    delay: numericText().optional().describe("Seconds to hide the message, 0 to 900."),
    attributes: messageAttributesInput.optional(),
  }),
  annotations: CREATES,
  handler: async ({ queue, delay, ...message }, context) => {
    const { sqs } = context.services;
    const target = await queueNamed(context.services, queue);
    if (target.fifo && Number(delay ?? 0) !== 0) throw new Error(FIFO_DELAY_MESSAGE);
    // Form rules depend on the queue (FIFO, max size), so validate after reading the queue
    const values = parseForm(
      sendMessageSchema({
        fifo: target.fifo,
        contentBasedDedup: target.settings.contentBasedDedup,
        maxMessageSize: target.settings.maxMessageSize,
      }),
      { ...message, delaySeconds: delay },
      { delaySeconds: "delay" },
    );
    if (!target.fifo) refuseFifoFields(message);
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
    const target = await queueNamed(context.services, queue);
    const messages = await sqs.pollMessages(target);

    return ok(
      { messages: messages.map((message) => messageView(message, true)) },
      queueUrl(context, target.name),
    );
  },
});

const ignored = z.unknown().optional();

/** Takes a message as sqs_poll_message returned it, so the caller doesn't have to strip the rest. */
const polledMessage = z.strictObject({
  messageId: z.string(),
  receiptHandle: z.string(),
  body: ignored,
  truncated: ignored,
  attributes: ignored,
  receiveCount: ignored,
  sentAt: ignored,
});

const deleteMessage = defineTool({
  name: "sqs_delete_message",
  description:
    "Deletes messages received with sqs_poll_message (needs their messageId and receiptHandle).",
  inputSchema: withAliases(
    byQueue.extend({
      messages: z
        .array(
          withAliases(polledMessage, { MessageId: "messageId", ReceiptHandle: "receiptHandle" }),
        )
        .min(1),
    }),
    QUEUE_ALIASES,
  ),
  annotations: DESTROYS,
  handler: async ({ queue, messages }, context) => {
    const { sqs } = context.services;
    const target = await queueNamed(context.services, queue);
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
  inputSchema: withAliases(z.strictObject({ queue: queueName }), QUEUE_ALIASES),
  annotations: DESTROYS,
  handler: async ({ queue: name }, context) => {
    const { sqs } = context.services;
    const queue = await queueNamed(context.services, name);
    await sqs.purgeQueue(queue);
    return ok({ purged: queue.name }, queueUrl(context, queue.name));
  },
});

const startRedrive = defineTool({
  name: "sqs_start_redrive",
  description:
    "Moves the messages of a dead-letter queue back to the queues they came from. Follow it with sqs_read_queue method redrive and read moved and toMove, not only status: Floci reports COMPLETED even when 0 messages moved (messages sent straight to the dead-letter queue).",
  inputSchema: withAliases(z.strictObject({ queue: queueName }), QUEUE_ALIASES),
  annotations: CREATES,
  handler: async ({ queue: name }, context) => {
    const { sqs } = context.services;
    const queue = await queueNamed(context.services, name);
    const { TaskHandle } = await sqs.startRedrive(queue);
    return ok({ taskHandle: TaskHandle }, queueUrl(context, queue.name));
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
    const target = await queueNamed(context.services, queue);
    refuseUnusedOptions("sqs", trigger);
    const { UUID } = await sqs.addTrigger(target, trigger);

    return ok(
      {
        id: mappingId(UUID),
        queue: target.name,
        function: trigger.functionName,
        enabled: trigger.enabled,
      },
      queueUrl(context, target.name, QUEUE_TABS.triggers),
    );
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
