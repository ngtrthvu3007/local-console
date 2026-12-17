import type { BrokerSummary, DescribeBrokerResponse } from "@aws-sdk/client-mq";
import { z } from "zod";
import {
  basicAuthorization,
  BROKER_RUNNING,
  BROKER_TABS,
  brokerLogGroup,
  COMPOSE_NOTE,
  CREATE_QUEUE_DEFAULTS,
  createBrokerSchema,
  createQueueSchema,
  DELETE_BROKERS_NOTE,
  ENGINE_LABEL,
  FAILED_STATES,
  HOST_PORT_HINT,
  MQ_SERVICE_ID,
  mqRoutes,
  PASSWORD_NOTE,
  publishSchema,
  REBOOT_NOTE,
  signInSchema,
  type BrokerRef,
} from "@localconsole/core/mq";
import { runEach, withTab } from "@localconsole/core/shared";
import {
  createQueue as createRabbitQueue,
  deleteQueue as deleteRabbitQueue,
  listExchanges,
  listQueues,
  peek,
  publish,
  purgeQueue as purgeRabbitQueue,
  type Rabbit,
} from "../../routes/rabbitmq/client.ts";
import {
  DEFAULT_EXCHANGE,
  DEFAULT_EXCHANGE_NOTE,
  DURABLE_NOTE,
  exchangeValue,
  MESSAGE_COUNT_NOTE,
  NOT_ROUTED_TEXT,
  PEEK_COUNT,
  PEEK_NOTE,
  peekInputSchema,
  type PeekedMessage,
  type Queue,
} from "../../routes/rabbitmq/contract.ts";
import { APP_DATA_WARNING, GET_METHOD, LIST_METHOD, MCP_MAX_TEXT_CHARS } from "../constants.ts";
import {
  jsonInput,
  nameOf,
  pageShape,
  renamedFormInput,
  required,
  requiredUnlessList,
  withoutEmpty,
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

const SIGN_IN_NOTE = "Sign in with the user the broker was created with.";

const brokerName = nameOf("broker").describe("Broker ID or name.");
const queueName = nameOf("queue").describe("Queue name.");
const signInFields = {
  broker: brokerName,
  username: signInSchema.shape.username.describe("User of the broker."),
  password: signInSchema.shape.password.describe("Password of that user."),
};

const brokersUrl = ({ consoleUrl }: ToolContext) => consoleUrl(mqRoutes.brokers);
const brokerUrl = ({ consoleUrl }: ToolContext, id: string, tab: string = BROKER_TABS.queues) =>
  consoleUrl(withTab(mqRoutes.broker(id), tab, BROKER_TABS.queues));

function findBroker(brokers: readonly BrokerSummary[], broker: string): BrokerRef | undefined {
  const found =
    brokers.find(({ BrokerId }) => BrokerId === broker) ??
    brokers.find(({ BrokerName }) => BrokerName === broker);

  return found && { id: found.BrokerId ?? "", name: found.BrokerName ?? "" };
}

/** Floci describes a broker by ID only, and broker names are unique. */
async function brokerRef({ services }: ToolContext, broker: string) {
  const found = findBroker(await services.mq.listBrokers(), broker);
  if (!found) throw new Error(`Broker ${broker} not found.`);

  return found;
}

const brokerView = (broker: BrokerSummary | DescribeBrokerResponse) =>
  withoutEmpty({
    broker: broker.BrokerId,
    name: broker.BrokerName,
    state: broker.BrokerState,
    createdAt: broker.Created,
  });

const brokerDetails = (broker: DescribeBrokerResponse) => {
  const instance = broker.BrokerInstances?.[0];

  return withoutEmpty({
    ...brokerView(broker),
    arn: broker.BrokerArn,
    engine: `${ENGINE_LABEL} ${broker.EngineVersion}`,
    deploymentMode: broker.DeploymentMode,
    instanceType: broker.HostInstanceType,
    amqpEndpoint: instance?.Endpoints?.[0],
    managementUrl: instance?.ConsoleURL,
    logGroup: brokerLogGroup(broker.BrokerId ?? ""),
    hint: `${COMPOSE_NOTE} ${HOST_PORT_HINT}`,
  });
};

const readBroker = defineTool({
  name: "mq_read_broker",
  description: `Reads Amazon MQ brokers (RabbitMQ). method list: every broker with its state; get: one broker with its addresses, which work once state is ${BROKER_RUNNING}; hint says where each address can be reached from.`,
  inputSchema: z
    .strictObject({
      method: z.enum([LIST_METHOD, GET_METHOD]),
      broker: brokerName.optional().describe("Broker ID or name. Required unless method is list."),
      ...pageShape,
    })
    .superRefine(requiredUnlessList("broker")),
  annotations: READ_ONLY,
  handler: async ({ method, broker, limit, nextToken }, context) => {
    const { mq } = context.services;

    if (method === LIST_METHOD) {
      const { items, ...rest } = page(await mq.listBrokers(), limit, nextToken);

      return ok({ ...rest, items: items.map(brokerView) }, brokersUrl(context));
    }

    const { id } = await brokerRef(context, required(broker, "broker"));

    return ok(brokerDetails(await mq.getBroker(id)), brokerUrl(context, id, BROKER_TABS.details));
  },
});

const createBroker = defineTool({
  name: "mq_create_broker",
  description: `Creates a RabbitMQ broker with one user. It takes a few seconds, longer the first time while Floci downloads RabbitMQ: read it with mq_read_broker until state is ${BROKER_RUNNING}; ${FAILED_STATES.join(" or ")} means it failed. ${PASSWORD_NOTE} The queue and message tools need it too.`,
  inputSchema: renamedFormInput(
    createBrokerSchema,
    {},
    {},
    { name: { to: "broker", describe: "Name of the new broker." } },
  ),
  annotations: CREATES,
  handler: async (values, context) => {
    const { BrokerId: id = "" } = await context.services.mq.createBroker(values);

    return ok({ broker: id, name: values.name }, brokerUrl(context, id, BROKER_TABS.details));
  },
});

const rebootBroker = defineTool({
  name: "mq_reboot_broker",
  description: `Reboots a running broker. ${REBOOT_NOTE}`,
  inputSchema: z.strictObject({ broker: brokerName }),
  annotations: UPDATES,
  handler: async ({ broker }, context) => {
    const { id } = await brokerRef(context, broker);
    await context.services.mq.rebootBroker(id);

    return ok({ broker: id }, brokerUrl(context, id, BROKER_TABS.details));
  },
});

const deleteBroker = defineTool({
  name: "mq_delete_broker",
  description: `Deletes brokers. ${DELETE_BROKERS_NOTE} The log group of each one (logGroup in mq_read_broker) stays: delete it with logs_delete_log_group.`,
  inputSchema: z.strictObject({ brokers: z.array(brokerName).min(1) }),
  annotations: DESTROYS,
  handler: async ({ brokers }, context) => {
    const { mq } = context.services;
    const existing = await mq.listBrokers();
    const refs = brokers.map((name) => findBroker(existing, name) ?? { id: name, name });

    return bulkResult(await mq.deleteBrokers(refs), brokersUrl(context));
  },
});

async function rabbitFor(
  context: ToolContext,
  { broker, username, password }: z.output<z.ZodObject<typeof signInFields>>,
) {
  const { id } = await brokerRef(context, broker);
  const authorization = basicAuthorization(username, password);
  const rabbit: Rabbit = (path, init) => context.services.rabbit(id, authorization, path, init);

  return { id, rabbit };
}

const queueView = ({ name, type, durable, messages }: Queue) =>
  withoutEmpty({ queue: name, type, durable, messages });

const readQueue = defineTool({
  name: "mq_read_queue",
  description: `Lists the queues of a broker with their message counts. ${MESSAGE_COUNT_NOTE} No messages field: there is no count for that queue yet. ${SIGN_IN_NOTE}`,
  inputSchema: z.strictObject({ ...signInFields, ...pageShape }),
  annotations: READ_ONLY,
  handler: async ({ limit, nextToken, ...signIn }, context) => {
    const { id, rabbit } = await rabbitFor(context, signIn);
    const { items, ...rest } = page(await listQueues(rabbit), limit, nextToken);

    return ok({ ...rest, items: items.map(queueView) }, brokerUrl(context, id));
  },
});

const readExchange = defineTool({
  name: "mq_read_exchange",
  description: `Lists the exchanges of a broker that messages can be published to. ${DEFAULT_EXCHANGE_NOTE} ${SIGN_IN_NOTE}`,
  inputSchema: z.strictObject({ ...signInFields, ...pageShape }),
  annotations: READ_ONLY,
  handler: async ({ limit, nextToken, ...signIn }, context) => {
    const { id, rabbit } = await rabbitFor(context, signIn);
    const { items, ...rest } = page(await listExchanges(rabbit), limit, nextToken);

    return ok(
      {
        ...rest,
        items: items.map(({ name, ...exchange }) => ({
          exchange: exchangeValue(name),
          ...exchange,
        })),
      },
      brokerUrl(context, id, BROKER_TABS.exchanges),
    );
  },
});

/** Properties hold the headers, which can be longer than the payload (a stack trace), so they share the size limit. */
function messageView(
  { payload, exchange, properties, truncated: cutByRabbit, ...message }: PeekedMessage,
  max: number,
) {
  const propertiesLength = Object.keys(properties).length && JSON.stringify(properties).length;
  const fits = propertiesLength < max;
  const { text, truncated } = truncateText(payload, fits ? max - propertiesLength : max);

  return {
    payload: text,
    ...((truncated || cutByRabbit || !fits) && { truncated: true }),
    ...message,
    exchange: exchangeValue(exchange),
    ...(propertiesLength > 0 && fits && { properties }),
  };
}

const peekMessage = defineTool({
  name: "mq_peek_message",
  description: `Reads the first messages of a queue. ${PEEK_NOTE} truncated: the payload was cut or its long properties left out; a smaller count shows more of each message. payloadEncoding base64: a binary payload, or text cut inside a character. ${SIGN_IN_NOTE} ${APP_DATA_WARNING}`,
  inputSchema: z.strictObject({
    ...signInFields,
    queue: queueName,
    count: peekInputSchema.shape.count
      .default(PEEK_COUNT.default)
      .describe("How many messages to read."),
  }),
  annotations: CREATES,
  handler: async ({ queue, count, ...signIn }, context) => {
    const { id, rabbit } = await rabbitFor(context, signIn);
    const messages = await peek(rabbit, queue, count);
    const maxPayload = Math.floor(MCP_MAX_TEXT_CHARS / messages.length);

    return ok(
      { items: messages.map((message) => messageView(message, maxPayload)) },
      brokerUrl(context, id),
    );
  },
});

const createQueue = defineTool({
  name: "mq_create_queue",
  description: `Creates a queue. durable (default true): ${DURABLE_NOTE} ${SIGN_IN_NOTE}`,
  inputSchema: renamedFormInput(createQueueSchema, CREATE_QUEUE_DEFAULTS, signInFields, {
    name: { to: "queue", describe: "Name of the new queue." },
  }),
  annotations: CREATES,
  handler: async ({ name, durable, ...signIn }, context) => {
    const { id, rabbit } = await rabbitFor(context, signIn);
    await createRabbitQueue(rabbit, name, { durable });

    return ok({ queue: name }, brokerUrl(context, id));
  },
});

const deleteQueue = defineTool({
  name: "mq_delete_queue",
  description: `Deletes queues with their messages. ${SIGN_IN_NOTE}`,
  inputSchema: z.strictObject({ ...signInFields, queues: z.array(queueName).min(1) }),
  annotations: DESTROYS,
  handler: async ({ queues, ...signIn }, context) => {
    const { id, rabbit } = await rabbitFor(context, signIn);

    return bulkResult(
      await runEach(queues, String, (queue) => deleteRabbitQueue(rabbit, queue)),
      brokerUrl(context, id),
    );
  },
});

const purgeQueue = defineTool({
  name: "mq_purge_queue",
  description: `Deletes every message in a queue; the queue stays. ${SIGN_IN_NOTE}`,
  inputSchema: z.strictObject({ ...signInFields, queue: queueName }),
  annotations: DESTROYS,
  handler: async ({ queue, ...signIn }, context) => {
    const { id, rabbit } = await rabbitFor(context, signIn);
    await purgeRabbitQueue(rabbit, queue);

    return ok({ purged: queue }, brokerUrl(context, id));
  },
});

const publishMessage = defineTool({
  name: "mq_publish_message",
  description: `Publishes a message to an exchange. routed says whether a queue got it. ${DEFAULT_EXCHANGE_NOTE} ${SIGN_IN_NOTE}`,
  inputSchema: renamedFormInput(
    publishSchema,
    { exchange: DEFAULT_EXCHANGE, routingKey: "" },
    { ...signInFields, payload: jsonInput.describe("Message text; an object is sent as JSON.") },
    { exchange: { to: "exchange", describe: "Exchange name, as in mq_read_exchange." } },
  ),
  annotations: CREATES,
  handler: async ({ exchange, routingKey, payload, ...signIn }, context) => {
    const { id, rabbit } = await rabbitFor(context, signIn);
    const { routed } = await publish(rabbit, exchange, { routingKey, payload });

    return ok({ routed, ...(!routed && { warning: NOT_ROUTED_TEXT }) }, brokerUrl(context, id));
  },
});

export const MQ_TOOLS: ToolGroup = {
  id: MQ_SERVICE_ID,
  tools: [
    readBroker,
    readQueue,
    readExchange,
    peekMessage,
    createBroker,
    rebootBroker,
    deleteBroker,
    createQueue,
    deleteQueue,
    purgeQueue,
    publishMessage,
  ],
};
