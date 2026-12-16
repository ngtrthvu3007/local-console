import { describe, expect, it } from "vitest";
import {
  basicAuthorization,
  COMPOSE_NOTE,
  DELETE_BROKERS_NOTE,
  HOST_PORT_HINT,
  PASSWORD_NOTE,
  REBOOT_NOTE,
} from "@localconsole/core/mq";
import { APP_DATA_WARNING, DEFAULT_GROUPS, MCP_MAX_TEXT_CHARS } from "../../src/mcp/constants.ts";
import { MQ_TOOLS } from "../../src/mcp/tools/mq.ts";
import { HttpError } from "../../src/middleware/error.ts";
import { NOT_ROUTED_TEXT, PEEK_NOTE } from "../../src/routes/rabbitmq/contract.ts";
import { toolKit } from "./toolKit.ts";

const { tool, namesWith, messagesOf, run: kitRun } = toolKit(MQ_TOOLS);

const ID = "b-1";
const NAME = "orders";
const DETAIL_PATH = `/mq/brokers/${ID}`;
const CREATED = new Date("2026-12-16T00:00:00Z");
const SUMMARY = { BrokerId: ID, BrokerName: NAME, BrokerState: "RUNNING", Created: CREATED };
const PASSWORD = "lc-password-12";
const SIGN_IN = { broker: NAME, username: "admin", password: PASSWORD };
const AUTHORIZATION = basicAuthorization("admin", PASSWORD);
const NOT_FOUND = "The queue or exchange doesn't exist";

interface Call {
  path: string;
  method?: string;
  body?: unknown;
}

/** answer gives RabbitMQ's response to a call; undefined is a queue or exchange that doesn't exist. */
function setup(answer: (call: Call) => unknown = () => null) {
  const sent: [string, unknown][] = [];
  const services = {
    rabbit: async (broker: string, authorization: string, path: string, init: object = {}) => {
      const call = { path, ...init };
      sent.push(["rabbit", { broker, authorization, ...call }]);
      const response = answer(call);
      if (response === undefined) throw new HttpError(404, "NotFound", NOT_FOUND);
      return response;
    },
    mq: {
      listBrokers: async () => [SUMMARY, { BrokerId: "b-9", BrokerName: "other" }],
      getBroker: async (id: string) => ({
        ...SUMMARY,
        BrokerId: id,
        BrokerArn: "arn:aws:mq:us-east-1:000000000000:broker:orders:b-1",
        EngineVersion: "3.13",
        DeploymentMode: "SINGLE_INSTANCE",
        HostInstanceType: "mq.t3.micro",
        BrokerInstances: [
          { ConsoleURL: "http://172.28.0.6:15672", Endpoints: ["amqp://172.28.0.6:5672"] },
        ],
      }),
      createBroker: async (input: unknown) => {
        sent.push(["createBroker", input]);
        return { BrokerId: "b-2" };
      },
      rebootBroker: async (id: string) => {
        sent.push(["rebootBroker", id]);
      },
      deleteBrokers: async (brokers: unknown[]) => {
        sent.push(["deleteBrokers", brokers]);
        return { count: brokers.length, failures: [] };
      },
    },
  };

  return { services, sent };
}

const run = (name: string, input: unknown, services: object = setup().services) =>
  kitRun(`mq_${name}`, input, services);

async function data(name: string, input: unknown, services?: object) {
  const result = await run(name, input, services);
  expect(result.isError, result.content[0].text).toBeFalsy();
  const body = { ...result.structuredContent };
  delete body.consoleUrl;
  return body;
}

async function errorOf(name: string, input: unknown, services?: object) {
  const result = await run(name, input, services);
  expect(result.isError).toBe(true);
  return result.content[0].text;
}

describe("mq_read_broker", () => {
  const ROW = { broker: ID, name: NAME, state: "RUNNING", createdAt: CREATED.toISOString() };

  it("lists brokers, a page at a time", async () => {
    expect(await data("read_broker", { method: "list", limit: 1 })).toEqual({
      items: [ROW],
      nextToken: "1",
    });
  });

  it.each([ID, NAME])("gets one by %s, with how to connect", async (broker) => {
    expect(await data("read_broker", { method: "get", broker })).toEqual({
      ...ROW,
      arn: "arn:aws:mq:us-east-1:000000000000:broker:orders:b-1",
      engine: "RabbitMQ 3.13",
      deploymentMode: "SINGLE_INSTANCE",
      instanceType: "mq.t3.micro",
      amqpEndpoint: "amqp://172.28.0.6:5672",
      managementUrl: "http://172.28.0.6:15672",
      logGroup: `/aws/amazonmq/broker/${ID}/general`,
      hint: `${COMPOSE_NOTE} ${HOST_PORT_HINT}`,
    });
  });

  it("needs a broker that exists, unless it lists", async () => {
    expect(messagesOf("mq_read_broker", { method: "get" })).toEqual([
      'Enter broker for method "get".',
    ]);
    expect(await errorOf("read_broker", { method: "get", broker: "nope" })).toBe(
      "Broker nope not found.",
    );
  });

  it("links to the list or the Details tab", async () => {
    const urlOf = async (input: object) =>
      (await run("read_broker", input)).structuredContent?.consoleUrl;
    expect(await urlOf({ method: "list" })).toBe("/mq/brokers");
    expect(await urlOf({ method: "get", broker: NAME })).toBe(`${DETAIL_PATH}?tab=details`);
  });
});

describe("creating, rebooting and deleting brokers", () => {
  it("creates a broker and says how to wait for it", async () => {
    const { services, sent } = setup();
    const input = { broker: "jobs", username: "admin", password: PASSWORD };
    expect(await data("create_broker", input, services)).toEqual({ broker: "b-2", name: "jobs" });
    expect(sent).toEqual([
      ["createBroker", { name: "jobs", username: "admin", password: PASSWORD }],
    ]);
    expect(messagesOf("mq_create_broker", { ...input, password: "short" })).toContain(
      "Must be at least 12 characters.",
    );
    expect(tool("mq_create_broker").description).toContain(PASSWORD_NOTE);
    expect(tool("mq_create_broker").description).toContain("mq_read_broker");
    expect(tool("mq_create_broker").description).toContain("CREATION_FAILED");
  });

  it("reboots by name with the broker ID", async () => {
    const { services, sent } = setup();
    expect(await data("reboot_broker", { broker: NAME }, services)).toEqual({ broker: ID });
    expect(sent).toEqual([["rebootBroker", ID]]);
    expect(await errorOf("reboot_broker", { broker: "nope" }, services)).toBe(
      "Broker nope not found.",
    );
    expect(tool("mq_reboot_broker").description).toContain(REBOOT_NOTE);
  });

  it("deletes brokers by name or ID and leaves a wrong one for Floci to report", async () => {
    const { services, sent } = setup();
    expect(await data("delete_broker", { brokers: [NAME, "b-9", "nope"] }, services)).toEqual({
      count: 3,
    });
    expect(sent).toEqual([
      [
        "deleteBrokers",
        [
          { id: ID, name: NAME },
          { id: "b-9", name: "other" },
          { id: "nope", name: "nope" },
        ],
      ],
    ]);
    expect(tool("mq_delete_broker").description).toContain(DELETE_BROKERS_NOTE);
    expect(tool("mq_delete_broker").description).toContain("logs_delete_log_group");
  });
});

describe("mq tools", () => {
  it("lists the tools in the spec order with their annotations, off by default", () => {
    expect(MQ_TOOLS.tools.map(({ name }) => name)).toEqual([
      "mq_read_broker",
      "mq_read_queue",
      "mq_read_exchange",
      "mq_peek_message",
      "mq_create_broker",
      "mq_reboot_broker",
      "mq_delete_broker",
      "mq_create_queue",
      "mq_delete_queue",
      "mq_purge_queue",
      "mq_publish_message",
    ]);
    expect(namesWith("readOnlyHint")).toEqual([
      "mq_read_broker",
      "mq_read_queue",
      "mq_read_exchange",
    ]);
    expect(namesWith("idempotentHint")).toEqual(["mq_reboot_broker"]);
    expect(namesWith("destructiveHint")).toEqual([
      "mq_delete_broker",
      "mq_delete_queue",
      "mq_purge_queue",
    ]);
    expect(DEFAULT_GROUPS).not.toContain(MQ_TOOLS.id);
  });

  it.each([
    ["read_queue", {}],
    ["read_exchange", {}],
    ["peek_message", { queue: "jobs" }],
    ["create_queue", { queue: "jobs" }],
    ["delete_queue", { queues: ["jobs"] }],
    ["purge_queue", { queue: "jobs" }],
    ["publish_message", { payload: "x" }],
  ])("%s names a missing broker before it calls RabbitMQ", async (name, input) => {
    const { services, sent } = setup();
    expect(await errorOf(name, { ...SIGN_IN, broker: "nope", ...input }, services)).toBe(
      "Broker nope not found.",
    );
    expect(sent).toEqual([]);
  });
});

describe("reading queues and exchanges", () => {
  it("signs in to the broker and lists its queues, without a count until there is one", async () => {
    const { services, sent } = setup(() => [
      { name: "jobs", type: "classic", durable: true, messages: 0 },
      { name: "new", type: "quorum", durable: true },
    ]);
    expect(await data("read_queue", SIGN_IN, services)).toEqual({
      items: [
        { queue: "jobs", type: "classic", durable: true, messages: 0 },
        { queue: "new", type: "quorum", durable: true },
      ],
    });
    expect(sent).toMatchObject([["rabbit", { broker: ID, authorization: AUTHORIZATION }]]);
  });

  it("names the default exchange the way mq_publish_message takes it", async () => {
    const { services } = setup(() => [
      { name: "", type: "direct", durable: true, internal: false },
      { name: "amq.topic", type: "topic", durable: true, internal: false },
    ]);
    expect(await data("read_exchange", SIGN_IN, services)).toEqual({
      items: [
        { exchange: "amq.default", type: "direct", durable: true },
        { exchange: "amq.topic", type: "topic", durable: true },
      ],
    });
  });
});

describe("queues", () => {
  it("creates a durable queue unless told otherwise", async () => {
    const { services, sent } = setup(({ method }) => (method === "PUT" ? null : undefined));
    expect(await data("create_queue", { ...SIGN_IN, queue: "jobs" }, services)).toEqual({
      queue: "jobs",
    });
    expect(sent.at(-1)).toMatchObject([
      "rabbit",
      { path: "/queues/%2F/jobs", method: "PUT", body: { durable: true } },
    ]);
    expect(messagesOf("mq_create_queue", { ...SIGN_IN, queue: "amq.x" })).toEqual([
      "Can't start with amq.: RabbitMQ keeps that prefix for itself.",
    ]);
    expect(await errorOf("create_queue", { ...SIGN_IN, queue: "jobs" })).toBe(
      "A queue with this name already exists",
    );
  });

  it("deletes the queues that exist and names the others", async () => {
    const { services } = setup(({ path }) => (path.endsWith("/nope") ? undefined : null));
    const result = await run("delete_queue", { ...SIGN_IN, queues: ["jobs", "nope"] }, services);
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toEqual({
      count: 1,
      failures: [`nope: ${NOT_FOUND}`],
      consoleUrl: DETAIL_PATH,
    });
  });

  it("purges a queue", async () => {
    const { services, sent } = setup();
    expect(await data("purge_queue", { ...SIGN_IN, queue: "jobs" }, services)).toEqual({
      purged: "jobs",
    });
    expect(sent).toMatchObject([
      ["rabbit", { path: "/queues/%2F/jobs/contents", method: "DELETE" }],
    ]);
  });
});

describe("mq_publish_message", () => {
  it("publishes to the default exchange unless one is named", async () => {
    const { services, sent } = setup(() => ({ routed: true }));
    const message = { routingKey: "jobs", payload: "hi" };
    expect(await data("publish_message", { ...SIGN_IN, ...message }, services)).toEqual({
      routed: true,
    });
    await data("publish_message", { ...SIGN_IN, exchange: "amq.fanout", payload: "" }, services);
    expect(sent).toMatchObject([
      [
        "rabbit",
        {
          path: "/exchanges/%2F/amq.default/publish",
          body: { routing_key: "jobs", payload: "hi" },
        },
      ],
      ["rabbit", { path: "/exchanges/%2F/amq.fanout/publish", body: { routing_key: "" } }],
    ]);
  });

  it("warns when no queue got the message", async () => {
    const { services } = setup(() => ({ routed: false }));
    expect(await data("publish_message", { ...SIGN_IN, payload: "x" }, services)).toEqual({
      routed: false,
      warning: NOT_ROUTED_TEXT,
    });
  });
});

describe("links of the tools", () => {
  it("opens the tab of what was read or changed", async () => {
    const urlOf = async (name: string, input: object, answer?: () => unknown) =>
      (await run(name, input, setup(answer).services)).structuredContent?.consoleUrl;

    expect(await urlOf("read_exchange", SIGN_IN, () => [])).toBe(`${DETAIL_PATH}?tab=exchanges`);
    expect(await urlOf("read_queue", SIGN_IN, () => [])).toBe(DETAIL_PATH);
    expect(await urlOf("reboot_broker", { broker: NAME })).toBe(`${DETAIL_PATH}?tab=details`);
  });
});

describe("mq_peek_message", () => {
  const raw = (payload: string, rest: object = {}) => ({
    payload,
    payload_bytes: payload.length,
    payload_encoding: "string",
    routing_key: "jobs",
    exchange: "",
    redelivered: false,
    properties: [],
    ...rest,
  });
  const peek = (input: object, services?: object) =>
    data("peek_message", { ...SIGN_IN, queue: "jobs", ...input }, services);

  it("returns messages with their exchange and properties, an empty payload included", async () => {
    const { services, sent } = setup(() => [
      raw('{"a":1}', { properties: { message_id: "m1" }, redelivered: true }),
      raw("", { exchange: "amq.topic" }),
    ]);
    const common = { payloadEncoding: "string", routingKey: "jobs" };
    expect(await peek({}, services)).toEqual({
      items: [
        {
          ...common,
          payload: '{"a":1}',
          exchange: "amq.default",
          redelivered: true,
          properties: { message_id: "m1" },
        },
        { ...common, payload: "", exchange: "amq.topic", redelivered: false },
      ],
    });
    expect(sent).toMatchObject([["rabbit", { body: { count: 10 } }]]);
    expect(tool("mq_peek_message").description).toContain(PEEK_NOTE);
    expect(tool("mq_peek_message").description).toContain(APP_DATA_WARNING);
  });

  it("shares the size limit between the messages and marks what it cut", async () => {
    const half = MCP_MAX_TEXT_CHARS / 2;
    const { services } = setup(() => [raw("a".repeat(half + 1)), raw("b".repeat(half))]);
    const { items } = await peek({}, services);
    expect(items[0]).toMatchObject({ payload: "a".repeat(half), truncated: true });
    expect(items[1].payload).toBe("b".repeat(half));
    expect(items[1]).not.toHaveProperty("truncated");
  });

  it("marks what RabbitMQ itself cut, by the size the message really has", async () => {
    const { services } = setup(() => [
      raw("日", { payload_bytes: 50_001 }),
      raw("ok", { payload_bytes: 50_000 }),
    ]);
    const { items } = await peek({}, services);
    expect(items[0]).toMatchObject({ payload: "日", truncated: true });
    expect(items[1]).not.toHaveProperty("truncated");
  });

  it("counts properties in the size and leaves out those that are too long", async () => {
    const half = MCP_MAX_TEXT_CHARS / 2;
    const { services } = setup(() => [
      raw("small", { properties: { headers: { trace: "x".repeat(half) } } }),
      raw("p".repeat(half), { properties: { message_id: "m1" } }),
    ]);
    const result = await peek({}, services);
    expect(result.items[0]).toMatchObject({ payload: "small", truncated: true });
    expect(result.items[0]).not.toHaveProperty("properties");
    expect(result.items[1]).toMatchObject({ truncated: true, properties: { message_id: "m1" } });
    expect(JSON.stringify(result).length).toBeLessThan(MCP_MAX_TEXT_CHARS * 1.1);
  });

  it("takes 1 to 50 messages", () => {
    const input = { ...SIGN_IN, queue: "jobs" };
    expect(messagesOf("mq_peek_message", { ...input, count: 50 })).toBeUndefined();
    expect(messagesOf("mq_peek_message", { ...input, count: 51 })).toHaveLength(1);
  });
});
