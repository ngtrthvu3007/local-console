import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { SQS_TOOLS } from "../../src/mcp/tools/sqs.ts";
import { toolKit } from "./toolKit.ts";

const EPOCH = new Date(0).toISOString();
const ARN = "arn:aws:sqs:us-east-1:000000000000:orders";
const QUEUE = { name: "orders", url: "http://q/orders", arn: ARN, fifo: false };

const { tool, namesWith, messagesOf, run } = toolKit(SQS_TOOLS);

const advertised = (name: string) =>
  JSON.stringify(z.toJSONSchema(tool(name).inputSchema, { io: "input" }));

describe("SQS tools", () => {
  it("accepts numbers for number fields", () => {
    const schema = z.toJSONSchema(tool("sqs_update_queue").inputSchema, { io: "input" }) as any;
    expect(schema.properties.settings.properties.visibilityTimeout.type).toEqual(
      expect.arrayContaining(["string", "number"]),
    );
  });

  it("describes the nested fields of sqs_add_trigger", () => {
    const schema = z.toJSONSchema(tool("sqs_add_trigger").inputSchema, { io: "input" }) as any;
    expect(schema.properties.filterPatterns.items.properties.pattern.description).toContain(
      '{"body":',
    );
    expect(schema.properties.function.description).toBeTruthy();
  });

  it("says which unit maxMessageSizeKiB uses", () => {
    expect(tool("sqs_update_queue").description).toContain(
      "maxMessageSizeKiB is in KiB; sqs_read_queue returns maxMessageSize in bytes.",
    );
  });

  it("has the 11 tools of the spec", () => {
    expect(SQS_TOOLS.tools.map((item) => item.name)).toEqual([
      "sqs_read_queue",
      "sqs_peek_message",
      "sqs_create_queue",
      "sqs_update_queue",
      "sqs_delete_queue",
      "sqs_send_message",
      "sqs_poll_message",
      "sqs_delete_message",
      "sqs_purge_queue",
      "sqs_start_redrive",
      "sqs_add_trigger",
    ]);
  });

  it("marks read and destructive tools", () => {
    expect(namesWith("readOnlyHint")).toEqual(["sqs_read_queue", "sqs_peek_message"]);
    expect(namesWith("destructiveHint")).toEqual([
      "sqs_delete_queue",
      "sqs_delete_message",
      "sqs_purge_queue",
    ]);
    // Poll changes visibility and receive count: it writes but deletes nothing
    expect(tool("sqs_poll_message").annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: false,
    });
  });

  it("readQueue rejects get without name", () => {
    expect(messagesOf("sqs_read_queue", { method: "get" })).toEqual([
      'Enter queue for method "get".',
    ]);
    expect(messagesOf("sqs_read_queue", { method: "list" })).toBeUndefined();
  });

  it("checks create with the form schema and fills the form defaults", () => {
    expect(messagesOf("sqs_create_queue", { queue: "" })).toEqual(["Enter a queue name."]);
    expect(messagesOf("sqs_create_queue", { queue: "orders.fifo" })).toEqual([
      "Only FIFO queue names end with .fifo.",
    ]);
    expect(tool("sqs_create_queue").inputSchema.parse({ queue: "orders" })).toEqual({
      name: "orders",
      type: "standard",
      contentBasedDedup: false,
      encryption: "sse-sqs",
      kmsKeyId: "",
    });
  });

  it("checks a trigger like the Add trigger form (batch size turns into a number)", () => {
    expect(tool("sqs_add_trigger").inputSchema.parse({ queue: "q", function: "f" })).toMatchObject({
      queue: "q",
      functionName: "f",
      batchSize: 10,
      enabled: true,
    });
    expect(messagesOf("sqs_add_trigger", { queue: "q", function: "f", batchSize: "99" })).toEqual([
      "Enter a whole number from 1 to 10 messages.",
    ]);
  });

  it("refuses a queue that method list would ignore", () => {
    expect(messagesOf("sqs_read_queue", { method: "list", queue: "q" })).toEqual([
      "Method list doesn't use queue: use another method.",
    ]);
  });

  it("needs something to change on update", () => {
    expect(messagesOf("sqs_update_queue", { queue: "q" })).toEqual([
      "Send settings, deadLetter or both.",
    ]);
  });

  it("still takes the names the released tools used, and advertises only the new ones", () => {
    const parse = (name: string, input: unknown) => tool(name).inputSchema.parse(input);

    expect(parse("sqs_read_queue", { method: "get", name: "q" })).toMatchObject({ queue: "q" });
    expect(parse("sqs_purge_queue", { name: "q" })).toEqual({ queue: "q" });
    expect(parse("sqs_start_redrive", { name: "q" })).toEqual({ queue: "q" });
    expect(parse("sqs_update_queue", { name: "q", settings: { delay: 1 } })).toMatchObject({
      queue: "q",
    });
    expect(parse("sqs_delete_queue", { names: ["a"] })).toEqual({ queues: ["a"] });
    expect(parse("sqs_create_queue", { name: "q" })).toMatchObject({ name: "q" });
    expect(parse("sqs_add_trigger", { queue: "q", functionName: "f" })).toMatchObject({
      queue: "q",
      functionName: "f",
    });
    expect(
      parse("sqs_delete_message", {
        name: "q",
        messages: [{ MessageId: "m", ReceiptHandle: "r" }],
      }),
    ).toEqual({ queue: "q", messages: [{ messageId: "m", receiptHandle: "r" }] });

    for (const name of ["sqs_read_queue", "sqs_create_queue", "sqs_delete_queue"])
      expect(advertised(name)).not.toMatch(/"(name|names)":\{/);
    expect(advertised("sqs_add_trigger")).not.toContain("functionName");
    expect(advertised("sqs_delete_message")).not.toMatch(/MessageId|ReceiptHandle/);
  });

  it("creates a queue, or says it exists and leaves it alone", async () => {
    const createQueue = vi.fn();
    const services = (exists: boolean) => ({
      sqs: {
        queueExists: async () => exists,
        createQueue,
        getQueue: async () => ({ ...QUEUE, created: new Date(0) }),
      },
    });

    const created = await run("sqs_create_queue", { queue: "orders" }, services(false));
    expect(created.structuredContent).toMatchObject({
      created: EPOCH,
      name: "orders",
      arn: ARN,
    });
    expect(created.structuredContent).not.toHaveProperty("existed");
    expect(createQueue).toHaveBeenCalledTimes(1);

    const again = await run("sqs_create_queue", { name: "orders" }, services(true));
    expect(again.structuredContent).toMatchObject({
      created: EPOCH,
      existed: true,
      message: "Queue orders already exists; its settings were not changed.",
      arn: ARN,
    });
    expect(createQueue).toHaveBeenCalledTimes(1);
  });

  describe("sending", () => {
    const send = (queue: object, input: object, sendMessage = vi.fn(async () => ({}))) => ({
      result: run(
        "sqs_send_message",
        { queue: "orders", body: "hi", ...input },
        {
          sqs: {
            getQueue: async () => ({
              ...QUEUE,
              ...queue,
              settings: { contentBasedDedup: false, maxMessageSize: 1024 },
            }),
            sendMessage,
          },
        },
      ),
      sendMessage,
    });

    it("passes a delay and attributes to core", async () => {
      const { result, sendMessage } = send(
        {},
        { delay: 30, attributes: { type: "paid", amount: 5 } },
      );
      await result;
      expect(sendMessage).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          delaySeconds: 30,
          attributes: [
            { name: "type", type: "String", value: "paid" },
            { name: "amount", type: "Number", value: "5" },
          ],
        }),
      );
    });

    it("says a FIFO queue has no delay per message", async () => {
      const { result, sendMessage } = send(
        { fifo: true },
        { delay: 30, groupId: "g", dedupId: "d" },
      );
      const { isError, content } = await result;
      expect(isError).toBe(true);
      expect(content[0].text).toContain("FIFO");
      expect(sendMessage).not.toHaveBeenCalled();
    });

    it("accepts a delay of 0 on a FIFO queue", async () => {
      const { result, sendMessage } = send(
        { fifo: true },
        { delay: 0, groupId: "g", dedupId: "d" },
      );
      const { isError, content } = await result;
      expect(isError, content[0].text).toBeFalsy();
      expect(sendMessage).toHaveBeenCalled();
    });
  });

  it("reads the redrive tasks of a queue", async () => {
    const task = {
      taskHandle: "h",
      status: "COMPLETED",
      moved: 1,
      toMove: 1,
      started: new Date(0),
    };
    const result = await run(
      "sqs_read_queue",
      { method: "redrive", queue: "orders" },
      { sqs: { getQueue: async () => QUEUE, listMoveTasks: async () => [task] } },
    );
    expect(result.structuredContent).toMatchObject({
      tasks: [{ ...task, started: EPOCH }],
    });
  });

  it("points sqs_start_redrive at the progress", () => {
    expect(tool("sqs_start_redrive").description).toContain("sqs_read_queue method redrive");
    expect(tool("sqs_start_redrive").description).toContain("moved");
  });

  it("returns messages in camelCase with an ISO sentAt, and the receipt handle only from poll", async () => {
    const message = {
      MessageId: "m1",
      Body: "hello",
      ReceiptHandle: "r1",
      MD5OfBody: "abc",
      Attributes: { SentTimestamp: "1700000000000", ApproximateReceiveCount: "2" },
    };
    const sqs = {
      getQueue: async () => QUEUE,
      peekMessages: async () => [message],
      pollMessages: async () => [message],
    };

    const peeked = await run("sqs_peek_message", { queue: "orders" }, { sqs });
    expect(peeked.structuredContent?.items).toEqual([
      { messageId: "m1", body: "hello", receiveCount: 2, sentAt: "2023-11-14T22:13:20.000Z" },
    ]);

    const polled = await run("sqs_poll_message", { queue: "orders" }, { sqs });
    expect(polled.structuredContent?.messages).toEqual([
      {
        messageId: "m1",
        body: "hello",
        receiptHandle: "r1",
        receiveCount: 2,
        sentAt: "2023-11-14T22:13:20.000Z",
      },
    ]);
  });

  it("deletes messages with the AWS field names", async () => {
    const deleteMessages = vi.fn(async () => ({ count: 1, deleted: ["m1"], failures: [] }));
    await run(
      "sqs_delete_message",
      { queue: "orders", messages: [{ MessageId: "m1", ReceiptHandle: "r1" }] },
      { sqs: { getQueue: async () => QUEUE, deleteMessages } },
    );

    expect(deleteMessages).toHaveBeenCalledWith(QUEUE, [{ MessageId: "m1", ReceiptHandle: "r1" }]);
  });

  it("gives triggers the mapping:<UUID> id that Lambda tools take", async () => {
    const sqs = {
      getQueue: async () => QUEUE,
      addTrigger: async () => ({ UUID: "u-1" }),
      listTriggers: async () => [
        {
          UUID: "u-1",
          FunctionArn: "arn:aws:lambda:us-east-1:000000000000:function:worker",
          State: "Enabled",
          BatchSize: 10,
        },
      ],
    };

    const added = await run("sqs_add_trigger", { queue: "orders", function: "worker" }, { sqs });
    expect(added.structuredContent?.id).toBe("mapping:u-1");

    const read = await run("sqs_read_queue", { method: "triggers", queue: "orders" }, { sqs });
    expect(read.structuredContent?.triggers).toEqual([
      { id: "mapping:u-1", function: "worker", state: "Enabled", batchSize: 10 },
    ]);
  });
});

describe("SQS queue references", () => {
  const deleteQueues = vi.fn(async (queues: object[]) => ({ count: queues.length, failures: [] }));
  const getQueue = vi.fn(async (name: string) => {
    if (name !== "orders") throw Object.assign(new Error("wsdl"), { name: "QueueDoesNotExist" });
    return QUEUE;
  });
  const sqs = { getQueue, deleteQueues, purgeQueue: async () => undefined };

  it("deletes the queues that exist and lists the others", async () => {
    const result = await run("sqs_delete_queue", { queues: ["nope", "orders"] }, { sqs });

    expect(deleteQueues).toHaveBeenCalledWith([QUEUE]);
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      count: 1,
      failures: ["nope: Queue nope not found."],
    });
  });

  it("lists every queue when none exists", async () => {
    const result = await run("sqs_delete_queue", { queues: ["a", "b"] }, { sqs });

    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      count: 0,
      failures: ["a: Queue a not found.", "b: Queue b not found."],
    });
  });

  it("answers an ARN with the name and link of the queue", async () => {
    const read = await run("sqs_read_queue", { method: "get", queue: ARN }, { sqs });
    const purged = await run("sqs_purge_queue", { queue: ARN }, { sqs });

    expect(read.structuredContent).toMatchObject({
      name: "orders",
      consoleUrl: "/sqs/queues/orders",
    });
    expect(purged.structuredContent).toEqual({
      purged: "orders",
      consoleUrl: "/sqs/queues/orders",
    });
    expect(getQueue).toHaveBeenLastCalledWith("orders");
  });
});

describe("sqs_create_queue kmsKeyId", () => {
  it("needs encryption sse-kms", () => {
    expect(messagesOf("sqs_create_queue", { queue: "orders", kmsKeyId: "alias/app" })).toEqual([
      "Set encryption to sse-kms to use kmsKeyId.",
    ]);
  });
});

describe("sqs_update_queue deadLetter", () => {
  const DLQ_ARN = `${ARN}-dlq`;
  const update = async (deadLetter?: object, settings?: object, redrivePolicy?: object) => {
    const sent: unknown[] = [];
    const sqs = {
      getQueue: async (name: string) => {
        if (name === "nope") throw Object.assign(new Error("x"), { name: "QueueDoesNotExist" });
        if (name === "orders") return { ...QUEUE, settings: {}, redrivePolicy };
        return { name, arn: ARN.replace("orders", name), fifo: name.endsWith(".fifo") };
      },
      updateSettings: async () => void sent.push("settings"),
      updateRedrivePolicy: async (_queue: unknown, policy: unknown) => void sent.push(policy),
    };
    const result = await run(
      "sqs_update_queue",
      { queue: "orders", deadLetter, settings },
      { sqs },
    );
    return { result, sent };
  };

  it.each(["orders-dlq", DLQ_ARN])("takes the queue as %s", async (deadLetterTargetArn) => {
    const { sent } = await update({ deadLetterTargetArn, maxReceiveCount: 3 });
    expect(sent).toEqual([{ deadLetterTargetArn: DLQ_ARN, maxReceiveCount: 3 }]);
  });

  it.each([
    ["nope", "Queue nope not found."],
    ["orders-dlq.fifo", "The dead-letter queue must be a standard queue, like orders."],
  ])("refuses %s before changing anything", async (deadLetterTargetArn, message) => {
    const { result, sent } = await update({ deadLetterTargetArn }, { delay: 5 });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(message);
    expect(sent).toEqual([]);
  });

  it("keeps the part that isn't sent", async () => {
    const current = { deadLetterTargetArn: DLQ_ARN, maxReceiveCount: 9 };

    expect((await update({ deadLetterTargetArn: "other" }, undefined, current)).sent).toEqual([
      { deadLetterTargetArn: ARN.replace("orders", "other"), maxReceiveCount: 9 },
    ]);
    expect((await update({ maxReceiveCount: 2 }, undefined, current)).sent).toEqual([
      { deadLetterTargetArn: DLQ_ARN, maxReceiveCount: 2 },
    ]);
  });

  it("needs a queue when there is none yet", async () => {
    const { result, sent } = await update({ maxReceiveCount: 2 });
    expect(result.content[0].text).toContain("Send a valid value for deadLetterTargetArn.");
    expect(sent).toEqual([]);
  });

  it("refuses the queue itself and a FIFO-only setting", async () => {
    expect((await update({ deadLetterTargetArn: "orders" })).result.content[0].text).toBe(
      "A queue can't be its own dead-letter queue.",
    );
    const { result, sent } = await update(undefined, { contentBasedDedup: true });
    expect(result.content[0].text).toBe("contentBasedDedup is for FIFO queues only.");
    expect(sent).toEqual([]);
  });

  it("turns it off", async () => {
    expect((await update({ enabled: false })).sent).toEqual([undefined]);
  });
});

describe("sqs_add_trigger", () => {
  const addWith = async (input: object) => {
    const addTrigger = vi.fn(async () => ({ UUID: "u1" }));
    const sqs = { getQueue: async () => QUEUE, addTrigger };
    const result = await run(
      "sqs_add_trigger",
      { queue: ARN, function: "sync", ...input },
      { sqs },
    );
    return { result, addTrigger };
  };

  it("says what it connected", async () => {
    expect((await addWith({})).result.structuredContent).toMatchObject({
      id: "mapping:u1",
      queue: "orders",
      function: "sync",
      enabled: true,
    });
  });

  it("points a failure destination to the dead-letter queue, where a queue sends failures", async () => {
    const { result, addTrigger } = await addWith({ onFailureArn: "arn:aws:sns:x" });

    expect(addTrigger).not.toHaveBeenCalled();
    expect(result.content[0].text).toBe(
      "onFailureArn has no effect on a trigger of source sqs. A queue retries a message maxReceiveCount times, then moves it to its dead-letter queue: set both with sqs_update_queue deadLetter.",
    );
  });
});

describe("SQS messages", () => {
  it("deletes messages exactly as sqs_poll_message returns them", async () => {
    const deleted: unknown[] = [];
    const sqs = {
      getQueue: async () => QUEUE,
      pollMessages: async () => [
        { MessageId: "m", ReceiptHandle: "r", Body: "x", Attributes: { SentTimestamp: "1" } },
      ],
      deleteMessages: async (_queue: unknown, messages: unknown[]) => {
        deleted.push(...messages);
        return { count: messages.length, failures: [] };
      },
    };
    const polled = await run("sqs_poll_message", { queue: "orders" }, { sqs });
    const result = await run(
      "sqs_delete_message",
      { queue: "orders", messages: polled.structuredContent?.messages },
      { sqs },
    );

    expect(result.isError, result.content[0].text).toBeFalsy();
    expect(deleted).toHaveLength(1);
  });

  it.each(["groupId", "dedupId"])("refuses %s on a standard queue", async (field) => {
    const result = await run(
      "sqs_send_message",
      { queue: "orders", body: "x", [field]: "g" },
      { sqs: { getQueue: async () => ({ ...QUEUE, settings: {} }) } },
    );
    expect(result.content[0].text).toBe(`${field} is for FIFO queues and topics only.`);
  });
});
