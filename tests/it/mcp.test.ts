import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { GetQueueAttributesCommand, GetQueueUrlCommand, SQSClient } from "@aws-sdk/client-sqs";
import { DeleteEmailIdentityCommand, SendEmailCommand, SESv2Client } from "@aws-sdk/client-sesv2";
import { CONSOLE_URL, consoleConfig, deleteMails, uniqueName, viaConsole } from "./helpers.ts";

// Calls the console's MCP with JSON-RPC over fetch, like a 2025 protocol client (the SDK's stateless path)
const PROTOCOL_VERSION = "2025-06-18";
const LONG_HTML_LENGTH = 25_000;
const MAX_TEXT_CHARS = 20_000;
const MAX_FILE_BYTES = 15_000;
const PNG_BYTES = 20_000;
const BYTE_VALUES = 256;
const POLL_TIMEOUT_MS = 30_000;
const FILTER_PREFIX = "in/";
const FILTER_SUFFIX = ".json";
const MISSED_PREFIX_KEY = "out/order.json";
const MISSED_SUFFIX_KEY = "in/order.txt";
const MATCHING_KEY = "in/match.json";
const BROKEN_PREFIX = "a/";
const NEXT_PREFIX = "b/";

interface ToolResult {
  isError?: boolean;
  content: { type: string; text: string }[];
  structuredContent?: Record<string, any>;
}

let requestId = 0;

async function rpc(method: string, params: object, query = "") {
  const response = await fetch(`${CONSOLE_URL}/mcp${query}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": PROTOCOL_VERSION,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++requestId, method, params }),
  });
  const text = await response.text();
  // The SDK returns SSE (one data: line) or JSON depending on the request
  const data = text.split("\n").find((line) => line.startsWith("data: "));
  return JSON.parse(data ? data.slice("data: ".length) : text);
}

const toolNames = async (query = "") =>
  ((await rpc("tools/list", {}, query)).result.tools as { name: string }[]).map(
    (tool) => tool.name,
  );

async function call(name: string, args: object = {}, query = ""): Promise<ToolResult> {
  const body = await rpc("tools/call", { name, arguments: args }, query);
  return body.result ?? { isError: true, content: [{ type: "text", text: body.error.message }] };
}

async function data(name: string, args: object = {}) {
  const result = await call(name, args);
  expect(result.isError, result.content[0]?.text).toBeFalsy();
  return result.structuredContent!;
}

let region: string;

beforeAll(async () => {
  region = (await consoleConfig()).region;
});

describe("tools/list", () => {
  it("has every tool of the first batch, without reset", async () => {
    const names = await toolNames();
    expect(names).toHaveLength(1 + 11 + 13 + 9);
    expect(names).toContain("floci_read_status");
    expect(names).not.toContain("floci_reset_data");
  });

  it("keeps only read tools with read_only=true", async () => {
    expect(await toolNames("?read_only=true")).toEqual([
      "floci_read_status",
      "sqs_read_queue",
      "sqs_peek_message",
      "ses_read_email",
      "ses_read_identity",
      "ses_read_template",
      "ses_read_configuration_set",
      "s3_read_bucket",
      "s3_read_object",
      "s3_get_object",
    ]);
  });

  it("refuses a write tool that read_only=true left out", async () => {
    const result = await call("sqs_delete_queue", { names: ["x"] }, "?read_only=true");
    expect(result.isError).toBe(true);
  });
});

describe("floci", () => {
  it("reads Floci status", async () => {
    const status = await data("floci_read_status");
    expect(status.services.sqs).toBeDefined();
    expect(status.consoleUrl).toBe(`${CONSOLE_URL}/`);
  });
});

describe("SQS lifecycle", () => {
  const name = uniqueName("mcp");
  const sqs = () => new SQSClient(viaConsole(region));

  afterAll(() => call("sqs_delete_queue", { names: [name] }));

  it("creates a queue and returns the same queue the console reads", async () => {
    const created = await data("sqs_create_queue", { name });
    expect(created.consoleUrl).toBe(`${CONSOLE_URL}/sqs/queues/${name}`);

    const { QueueUrl } = await sqs().send(new GetQueueUrlCommand({ QueueName: name }));
    const { Attributes } = await sqs().send(
      new GetQueueAttributesCommand({ QueueUrl, AttributeNames: ["All"] }),
    );
    const queue = await data("sqs_read_queue", { method: "get", name });
    expect(queue).toMatchObject({
      name,
      url: QueueUrl,
      arn: Attributes!.QueueArn,
      fifo: false,
      settings: { visibilityTimeout: Number(Attributes!.VisibilityTimeout) },
    });
  });

  it("sends, peeks, polls and deletes a message", async () => {
    const { messageId } = await data("sqs_send_message", { queue: name, body: "hello from mcp" });
    const peeked = await data("sqs_peek_message", { queue: name });
    expect(peeked.items.map((message: { MessageId: string }) => message.MessageId)).toContain(
      messageId,
    );

    const { messages } = await data("sqs_poll_message", { queue: name });
    expect(messages[0]).toMatchObject({ MessageId: messageId, Body: "hello from mcp" });
    const deleted = await data("sqs_delete_message", {
      queue: name,
      messages: [{ MessageId: messageId, ReceiptHandle: messages[0].ReceiptHandle }],
    });
    expect(deleted.count).toBe(1);
  });

  it("updates settings, purges and deletes the queue", async () => {
    const updated = await data("sqs_update_queue", {
      name,
      settings: { visibilityTimeout: "45" },
    });
    expect(updated.settings.visibilityTimeout).toBe(45);

    await data("sqs_send_message", { queue: name, body: "to purge" });
    await data("sqs_purge_queue", { name });
    await data("sqs_delete_queue", { names: [name] });

    const missing = await call("sqs_read_queue", { method: "get", name });
    expect(missing.isError).toBe(true);
    expect(missing.content[0].text).toMatch(/does not exist/i);
  });
});

describe("SES lifecycle", () => {
  const sender = `${uniqueName("mcp")}@example.com`;
  const ses = () => new SESv2Client(viaConsole(region));

  afterAll(async () => {
    await deleteMails((mail) => mail.Source === sender);
    await ses()
      .send(new DeleteEmailIdentityCommand({ EmailIdentity: sender }))
      .catch(() => undefined);
  });

  it("reads a long email an app sent, cut with a link to the console", async () => {
    await data("ses_create_identity", { email: sender });
    const identity = await data("ses_read_identity", { method: "get", name: sender });
    expect(identity.IdentityName).toBe(sender);

    await ses().send(
      new SendEmailCommand({
        FromEmailAddress: sender,
        Destination: { ToAddresses: ["to@example.com"] },
        Content: {
          Simple: {
            Subject: { Data: "long mail" },
            Body: { Html: { Data: `<p>${"a".repeat(LONG_HTML_LENGTH)}</p>` } },
          },
        },
      }),
    );

    const list = await data("ses_read_email", { method: "list", search: sender });
    expect(list.items).toHaveLength(1);
    const id = list.items[0].Id;
    expect(list.items[0]).not.toHaveProperty("Body");

    const email = await data("ses_read_email", { method: "get", id });
    expect(email.subject).toBe("long mail");
    expect(email.html.text).toHaveLength(MAX_TEXT_CHARS);
    expect(email.html.truncated).toBe(true);
    expect(email.consoleUrl).toBe(`${CONSOLE_URL}/ses/mailbox?email=${id}`);

    await data("ses_delete_email", { id });
    expect((await data("ses_read_email", { method: "list", search: sender })).items).toEqual([]);
  });

  it("says when an identity doesn't exist, then deletes the real one", async () => {
    const missing = await call("ses_read_identity", { method: "get", name: "nobody@example.com" });
    expect(missing.isError).toBe(true);
    expect(missing.content[0].text).toContain("doesn't exist");

    expect((await data("ses_delete_identity", { names: [sender] })).count).toBe(1);
  });
});

describe("S3 lifecycle", () => {
  const bucket = uniqueName("mcp");
  const queue = uniqueName("mcp-s3");
  const s3 = () => new S3Client({ ...viaConsole(region), forcePathStyle: true });
  const tooLarge = `File is too large for MCP, use the console: ${CONSOLE_URL}/s3/buckets/${bucket}/object?key=big.bin`;
  const jsonBody = JSON.stringify({ order: 1 });
  let queueArn: string;

  afterAll(async () => {
    await call("s3_delete_bucket", { bucket, emptyFirst: true });
    await call("sqs_delete_queue", { names: [queue] });
  });

  it("runs the S3 → SQS loop", async () => {
    await data("s3_create_bucket", { name: bucket });
    await data("sqs_create_queue", { name: queue });
    queueArn = (await data("sqs_read_queue", { method: "get", name: queue })).arn;
    await data("s3_create_notification", { bucket, destination: "sqs", arn: queueArn });
    await data("s3_put_object", {
      bucket,
      key: "in/order.json",
      contentBase64: Buffer.from(jsonBody).toString("base64"),
      contentType: "application/json",
    });

    await expect
      .poll(
        async () =>
          (await data("sqs_peek_message", { queue })).items.some(
            (message: { Body: string }) =>
              message.Body.includes("ObjectCreated:Put") && message.Body.includes("in/order.json"),
          ),
        { timeout: POLL_TIMEOUT_MS },
      )
      .toBe(true);

    const object = await data("s3_get_object", { bucket, key: "in/order.json" });
    expect(object.text).toBe(jsonBody);
  });

  it("round-trips binary bytes", async () => {
    const bytes = Buffer.from(Array.from({ length: BYTE_VALUES }, (_, index) => index));
    await data("s3_put_object", {
      bucket,
      key: "bytes.bin",
      contentBase64: bytes.toString("base64"),
      contentType: "application/octet-stream",
    });
    const object = await data("s3_get_object", { bucket, key: "bytes.bin" });
    expect(Buffer.from(object.base64, "base64").equals(bytes)).toBe(true);
  });

  it("enforces the file limit both ways", async () => {
    const put = (size: number) =>
      call("s3_put_object", {
        bucket,
        key: "limit.bin",
        contentBase64: Buffer.alloc(size).toString("base64"),
        contentType: "application/octet-stream",
      });
    expect((await put(MAX_FILE_BYTES)).isError).toBeFalsy();
    const over = await put(MAX_FILE_BYTES + 1);
    expect(over.isError).toBe(true);
    expect(over.content[0].text).toBe(
      `File is too large for MCP, use the console: ${CONSOLE_URL}/s3/buckets/${bucket}/upload`,
    );

    await s3().send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: "big.bin",
        Body: Buffer.alloc(MAX_FILE_BYTES + 1),
        ContentType: "application/octet-stream",
      }),
    );
    const big = await call("s3_get_object", { bucket, key: "big.bin" });
    expect(big.isError).toBe(true);
    expect(big.content[0].text).toBe(tooLarge);
  });

  it("refuses an image over the file limit as text", async () => {
    await s3().send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: "big.png",
        Body: Buffer.alloc(PNG_BYTES),
        ContentType: "image/png",
      }),
    );
    const result = await call("s3_get_object", { bucket, key: "big.png" });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(
      `File is too large for MCP, use the console: ${CONSOLE_URL}/s3/buckets/${bucket}/object?key=big.png`,
    );
    expect(result.structuredContent?.text).toBeUndefined();
  });

  it("says which object is missing", async () => {
    const result = await call("s3_get_object", { bucket, key: "nope.json" });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(`Object nope.json doesn't exist in bucket ${bucket}.`);
  });

  it("refuses an overlapping notification", async () => {
    const result = await call("s3_create_notification", {
      bucket,
      destination: "sqs",
      arn: queueArn,
    });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toMatch(/Overlaps/);
  });

  it("deletes a notification by ARN and refuses an unknown id", async () => {
    await data("s3_delete_notification", { bucket, id: queueArn });
    expect((await data("s3_read_bucket", { method: "notifications", bucket })).rules).toEqual([]);
    const again = await call("s3_delete_notification", { bucket, id: queueArn });
    expect(again.isError).toBe(true);
    expect(again.content[0].text).toBe(`Notification ${queueArn} doesn't exist.`);
  });

  it("deletes a folder key with everything under it", async () => {
    for (const key of ["in/a.json", "in/b.json"])
      await data("s3_put_object", {
        bucket,
        key,
        contentBase64: Buffer.from("{}").toString("base64"),
      });
    const deleted = await data("s3_delete_object", { bucket, objects: [{ key: "in/" }] });
    expect(deleted.count).toBeGreaterThanOrEqual(2);
    const listing = await data("s3_read_object", { method: "list", bucket, prefix: "in/" });
    expect(listing.items).toEqual([]);
  });

  it("deletes the bucket", async () => {
    await data("s3_delete_bucket", { bucket, emptyFirst: true });
    expect((await call("s3_read_bucket", { method: "get", bucket })).isError).toBe(true);
  });
});

describe("S3 notification filter", () => {
  const bucket = uniqueName("mcp-flt");
  const queue = uniqueName("mcp-flt");

  afterAll(async () => {
    await call("s3_delete_bucket", { bucket, emptyFirst: true });
    await call("sqs_delete_queue", { names: [queue] });
  });

  it("keeps a key that misses the prefix or the suffix out of the queue", async () => {
    await data("s3_create_bucket", { name: bucket });
    await data("sqs_create_queue", { name: queue });
    const { arn } = await data("sqs_read_queue", { method: "get", name: queue });
    await data("s3_create_notification", {
      bucket,
      destination: "sqs",
      arn,
      prefix: FILTER_PREFIX,
      suffix: FILTER_SUFFIX,
    });
    for (const key of [MISSED_PREFIX_KEY, MISSED_SUFFIX_KEY, MATCHING_KEY])
      await data("s3_put_object", {
        bucket,
        key,
        contentBase64: Buffer.from("{}").toString("base64"),
      });

    const bodies = async (): Promise<string[]> =>
      (await data("sqs_peek_message", { queue })).items.map(
        (message: { Body: string }) => message.Body,
      );
    await expect
      .poll(async () => (await bodies()).some((body) => body.includes(MATCHING_KEY)), {
        timeout: POLL_TIMEOUT_MS,
      })
      .toBe(true);

    const all = (await bodies()).join("\n");
    expect(all).not.toContain(MISSED_PREFIX_KEY);
    expect(all).not.toContain(MISSED_SUFFIX_KEY);
  });
});

describe("S3 notification with a missing target", () => {
  const bucket = uniqueName("mcp-brk");
  const queue = uniqueName("mcp-brk");
  const nextQueue = uniqueName("mcp-brk");

  afterAll(async () => {
    await call("s3_delete_bucket", { bucket, emptyFirst: true });
    for (const name of [queue, nextQueue]) await call("sqs_delete_queue", { names: [name] });
  });

  it("refuses a new rule until the broken rule is deleted by ARN", async () => {
    await data("s3_create_bucket", { name: bucket });
    await data("sqs_create_queue", { name: queue });
    await data("sqs_create_queue", { name: nextQueue });
    const { arn } = await data("sqs_read_queue", { method: "get", name: queue });
    const next = await data("sqs_read_queue", { method: "get", name: nextQueue });
    await data("s3_create_notification", {
      bucket,
      destination: "sqs",
      arn,
      prefix: BROKEN_PREFIX,
    });
    await data("sqs_delete_queue", { names: [queue] });

    const refused = await call("s3_create_notification", {
      bucket,
      destination: "sqs",
      arn: next.arn,
      prefix: NEXT_PREFIX,
    });
    expect(refused.isError).toBe(true);
    expect(refused.content[0].text).toBe(
      "InvalidArgument: Unable to validate the following destination configurations",
    );

    expect(await data("s3_delete_notification", { bucket, id: arn })).toMatchObject({ removed: 1 });
    await data("s3_create_notification", {
      bucket,
      destination: "sqs",
      arn: next.arn,
      prefix: NEXT_PREFIX,
    });
  });
});
