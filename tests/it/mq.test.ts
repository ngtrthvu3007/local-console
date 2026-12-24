import {
  CreateBrokerCommand,
  DeleteBrokerCommand,
  DescribeBrokerCommand,
  MqClient,
  RebootBrokerCommand,
} from "@aws-sdk/client-mq";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BROKER_RUNNING } from "../../core/src/services/mq/constants.ts";
import { consoleApi, consoleConfig, uniqueName, viaConsole, waitFor } from "./helpers.ts";

// Real RabbitMQ broker started by Floci; the console calls its management API via /api/mq
const USERNAME = "lcit";
// MQ requires a password of at least 12 characters
const PASSWORD = "lc-it-password-1";
const auth = {
  authorization: `Basic ${Buffer.from(`${USERNAME}:${PASSWORD}`).toString("base64")}`,
};
const queue = uniqueName("queue");
let mq: MqClient;
let brokerId: string | undefined;

beforeAll(async () => {
  mq = new MqClient(viaConsole((await consoleConfig()).region));
  const created = await mq.send(
    new CreateBrokerCommand({
      BrokerName: uniqueName("broker"),
      EngineType: "RABBITMQ",
      EngineVersion: "3.13",
      HostInstanceType: "mq.t3.micro",
      DeploymentMode: "SINGLE_INSTANCE",
      PubliclyAccessible: false,
      AutoMinorVersionUpgrade: true,
      Users: [{ Username: USERNAME, Password: PASSWORD }],
    }),
  );
  brokerId = created.BrokerId;
  // The console returns 409 BrokerNotReady until the broker is RUNNING and its management API answers
  await waitFor("RabbitMQ broker to answer through the console", async () => {
    const queues = await consoleApi("GET", `/api/mq/${brokerId}/queues`, { headers: auth });
    return queues.status === 200 ? queues.body : undefined;
  });
});

afterAll(async () => {
  if (brokerId) await mq.send(new DeleteBrokerCommand({ BrokerId: brokerId }));
});

describe("RabbitMQ through /api/mq", () => {
  it("asks for credentials before calling the broker", async () => {
    const { status, body } = await consoleApi("GET", `/api/mq/${brokerId}/queues`);
    expect(status).toBe(401);
    expect(body.message).toBe("Sign in to the broker first");
  });

  it("reports a wrong password as 401, not as a broker error", async () => {
    const wrong = { authorization: `Basic ${Buffer.from(`${USERNAME}:nope`).toString("base64")}` };
    const { status, body } = await consoleApi("GET", `/api/mq/${brokerId}/queues`, {
      headers: wrong,
    });
    expect(status).toBe(401);
    expect(body.message).toBe("Wrong username or password");
  });

  it("creates a queue, publishes to it, peeks and purges", async () => {
    const created = await consoleApi("PUT", `/api/mq/${brokerId}/queues/${queue}`, {
      headers: auth,
      body: { durable: true },
    });
    expect(created).toEqual({ status: 201, body: { name: queue } });

    // The default exchange routes by queue name
    const published = await consoleApi(
      "POST",
      `/api/mq/${brokerId}/exchanges/amq.default/publish`,
      {
        headers: auth,
        body: { routingKey: queue, payload: '{"orderId":1}' },
      },
    );
    expect(published.status).toBe(200);

    const peeked = await consoleApi("POST", `/api/mq/${brokerId}/queues/${queue}/peek`, {
      headers: auth,
      body: { count: 5 },
    });
    // Persistent, so the message survives the broker restart that comes with a Floci restart
    expect(peeked.body).toEqual([
      expect.objectContaining({
        payload: '{"orderId":1}',
        routingKey: queue,
        properties: expect.objectContaining({ delivery_mode: 2 }),
      }),
    ]);

    // Peek doesn't consume: purge still has messages to remove, then peek is empty
    await consoleApi("DELETE", `/api/mq/${brokerId}/queues/${queue}/messages`, { headers: auth });
    const empty = await consoleApi("POST", `/api/mq/${brokerId}/queues/${queue}/peek`, {
      headers: auth,
      body: { count: 5 },
    });
    expect(empty.body).toEqual([]);
  });

  it("says a mistyped queue doesn't exist", async () => {
    const { status, body } = await consoleApi(
      "POST",
      `/api/mq/${brokerId}/queues/${queue}-typo/peek`,
      { headers: auth, body: { count: 1 } },
    );
    expect(status).toBe(404);
    expect(body.message).toBe("The queue or exchange doesn't exist");
  });

  it("lists publishable exchanges, the default one under an empty name", async () => {
    const { body } = await consoleApi("GET", `/api/mq/${brokerId}/exchanges`, { headers: auth });
    const names = body.map((exchange: { name: string }) => exchange.name);
    // RabbitMQ names the default exchange ""; the web shows it as "(AMQP default)"
    expect(names).toEqual(expect.arrayContaining(["", "amq.direct", "amq.topic"]));
    // Internal exchanges can't be published to, so they are filtered out
    expect(names).not.toContain("amq.rabbitmq.trace");
  });

  it("describes the running broker with the URL of its management API", async () => {
    const broker = await mq.send(new DescribeBrokerCommand({ BrokerId: brokerId }));
    expect(broker.BrokerState).toBe(BROKER_RUNNING);
    expect(broker.BrokerInstances?.[0]?.ConsoleURL).toMatch(/^https?:\/\//);
  });

  it("accepts a reboot but keeps RabbitMQ running with its queues", async () => {
    await mq.send(new RebootBrokerCommand({ BrokerId: brokerId }));

    const broker = await mq.send(new DescribeBrokerCommand({ BrokerId: brokerId }));
    expect(broker.BrokerState).toBe(BROKER_RUNNING);
    const { body } = await consoleApi("GET", `/api/mq/${brokerId}/queues`, { headers: auth });
    expect(body.map((item: { name: string }) => item.name)).toContain(queue);
  });

  it("deletes the queue", async () => {
    const deleted = await consoleApi("DELETE", `/api/mq/${brokerId}/queues/${queue}`, {
      headers: auth,
    });
    expect(deleted.status).toBe(200);
    const { body } = await consoleApi("GET", `/api/mq/${brokerId}/queues`, { headers: auth });
    expect(body.map((item: { name: string }) => item.name)).not.toContain(queue);
  });

  it("answers 404 for an unknown broker", async () => {
    const { status, body } = await consoleApi("GET", `/api/mq/${uniqueName("missing")}/queues`, {
      headers: auth,
    });
    expect(status).toBe(404);
    expect(body.code).toBe("BrokerNotFound");
  });
});
