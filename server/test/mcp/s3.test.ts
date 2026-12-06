import { describe, expect, it } from "vitest";
import type { McpServer } from "@modelcontextprotocol/server";
import {
  CREATE_BUCKET_DEFAULTS,
  DEFAULT_ENCRYPTION_NOTE,
  FIFO_NOTIFICATION_MESSAGES,
  UPLOAD_ENCRYPTION_DEFAULTS,
} from "@localconsole/core/s3";
import { APP_DATA_WARNING } from "../../src/mcp/constants.ts";
import { S3_TOOLS } from "../../src/mcp/tools/s3.ts";
import type { ToolContext } from "../../src/mcp/tool.ts";

const QUEUE_ARN = "arn:aws:sqs:us-east-1:000000000000:orders";
const TOPIC_ARN = "arn:aws:sns:us-east-1:000000000000:orders";
const BUCKET = "invoices";

// Chạy handler thật: register vào server giả, bắt callback rồi gọi với input đã parse
async function run(name: string, input: unknown, current: object) {
  const saved: object[] = [];
  let callback: (input: unknown) => Promise<{ isError?: boolean; content: { text: string }[] }>;
  const server = {
    registerTool: (_name: string, _config: unknown, handler: typeof callback) => {
      callback = handler;
    },
  } as unknown as McpServer;
  const context = {
    services: {
      s3: {
        getBucketNotifications: async () => current,
        saveBucketNotifications: async (_bucket: string, configuration: object) => {
          saved.push(configuration);
        },
      },
    },
    consoleUrl: (path: string) => path,
  } as unknown as ToolContext;
  const found = tool(name);
  found.register(server, context);
  const result = await callback!(found.inputSchema.parse(input));
  return { result, saved: saved[0] };
}

const queueRule = (Id?: string) => ({ Id, QueueArn: QUEUE_ARN, Events: ["s3:ObjectCreated:*"] });
const create = { bucket: BUCKET, destination: "sqs", arn: QUEUE_ARN };

const tool = (name: string) => S3_TOOLS.tools.find((candidate) => candidate.name === name)!;
const namesWith = (hint: "readOnlyHint" | "destructiveHint") =>
  S3_TOOLS.tools.filter((candidate) => candidate.annotations[hint]).map((item) => item.name);
const messagesOf = (name: string, input: unknown) =>
  tool(name)
    .inputSchema.safeParse(input)
    .error?.issues.map((issue) => issue.message);

describe("S3 tools", () => {
  it("has the 3 read tools first", () => {
    expect(S3_TOOLS.tools.map((item) => item.name).slice(0, 3)).toEqual([
      "s3_read_bucket",
      "s3_read_object",
      "s3_get_object",
    ]);
  });

  it("readBucket needs bucket unless list", () => {
    expect(messagesOf("s3_read_bucket", { method: "get" })).toEqual([
      'Enter bucket for method "get".',
    ]);
    expect(messagesOf("s3_read_bucket", { method: "list" })).toBeUndefined();
  });

  it("readObject needs key for get and history", () => {
    expect(messagesOf("s3_read_object", { method: "get", bucket: "orders" })).toEqual([
      'Enter key for method "get".',
    ]);
    expect(messagesOf("s3_read_object", { method: "history", bucket: "orders" })).toEqual([
      'Enter key for method "history".',
    ]);
    expect(messagesOf("s3_read_object", { method: "list", bucket: "orders" })).toBeUndefined();
  });

  it("warns that object content and metadata are app data", () => {
    expect(tool("s3_read_object").description).toContain(APP_DATA_WARNING);
    expect(tool("s3_get_object").description).toContain(APP_DATA_WARNING);
  });

  it("states the Floci encryption limit and the notification ARN rules", () => {
    expect(tool("s3_create_bucket").description).toContain(DEFAULT_ENCRYPTION_NOTE);
    for (const arn of [
      "arn:aws:lambda:<region>:000000000000:function:my-function",
      "arn:aws:sqs:<region>:000000000000:my-queue",
      "arn:aws:sns:<region>:000000000000:my-topic",
    ]) {
      expect(tool("s3_create_notification").description).toContain(arn);
    }
    expect(tool("s3_create_notification").description).toContain("must exist");
    expect(tool("s3_create_notification").description).toContain(
      "S3 refuses every notification rule create or delete on the bucket while a rule that stays has a missing target: recreate every missing target with the same name first, then delete the rules you no longer need with s3_delete_notification.",
    );
    expect(tool("s3_create_notification").description).toContain(
      "FIFO (*.fifo) queues and topics are refused.",
    );
  });

  it("marks read and destructive tools", () => {
    expect(namesWith("readOnlyHint")).toEqual([
      "s3_read_bucket",
      "s3_read_object",
      "s3_get_object",
    ]);
    expect(namesWith("destructiveHint")).toEqual([
      "s3_put_object",
      "s3_delete_object",
      "s3_delete_bucket",
      "s3_delete_notification",
    ]);
    expect(tool("s3_create_bucket").annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: false,
    });
  });

  it("refuses bad base64 and fills upload defaults", () => {
    expect(
      tool("s3_put_object").inputSchema.safeParse({
        bucket: "invoices",
        key: "scans/2026-11.pdf",
        contentBase64: "not base64!",
      }).success,
    ).toBe(false);
    expect(
      tool("s3_put_object").inputSchema.parse({
        bucket: "invoices",
        key: "scans/2026-11.pdf",
        contentBase64: "aGk=",
      }),
    ).toMatchObject(UPLOAD_ENCRYPTION_DEFAULTS);
  });

  it("checks create bucket with the console rules", () => {
    expect(messagesOf("s3_create_bucket", { name: "Bad_Name" })).toEqual([
      "Use only lowercase letters, numbers, dots (.) and hyphens (-), and start and end with a letter or number.",
    ]);
    expect(
      messagesOf("s3_create_bucket", {
        name: "orders",
        tags: [
          { key: "env", value: "dev" },
          { key: "env", value: "test" },
        ],
      }),
    ).toEqual(["Tag keys must be unique."]);
    expect(tool("s3_create_bucket").inputSchema.parse({ name: "orders" })).toEqual({
      name: "orders",
      ...CREATE_BUCKET_DEFAULTS,
      tags: [],
    });
  });

  it("refuses a kmsKeyId that the chosen encryption would drop", () => {
    const upload = { bucket: "invoices", key: "scans/2026-11.pdf", contentBase64: "aGk=" };
    const refusal = [{ path: ["kmsKeyId"], message: "Set encryption to sse-kms to use kmsKeyId." }];
    const issuesOf = (name: string, input: unknown) =>
      tool(name)
        .inputSchema.safeParse(input)
        .error?.issues.map(({ path, message }) => ({ path, message }));

    expect(issuesOf("s3_put_object", { ...upload, kmsKeyId: "alias/invoices-key" })).toEqual(
      refusal,
    );
    expect(issuesOf("s3_create_bucket", { name: "orders", kmsKeyId: "alias/orders-key" })).toEqual(
      refusal,
    );
    expect(
      issuesOf("s3_put_object", {
        ...upload,
        encryption: "sse-kms",
        kmsKeyId: "alias/invoices-key",
      }),
    ).toBeUndefined();
    expect(
      issuesOf("s3_create_bucket", {
        name: "orders",
        encryption: "sse-kms",
        kmsKeyId: "alias/orders-key",
      }),
    ).toBeUndefined();
    expect(issuesOf("s3_put_object", { ...upload, kmsKeyId: "" })).toBeUndefined();
  });

  it("refuses an unknown field on a delete item instead of dropping it", () => {
    expect(
      messagesOf("s3_delete_object", {
        bucket: "invoices",
        objects: [{ key: "report.pdf", VersionId: "3HL4kqtJlcpXroDTDmJ" }],
      }),
    ).toEqual(['Unrecognized key: "VersionId"']);
  });

  it("refuses an unknown top-level field of a write tool instead of dropping it", () => {
    const upload = { bucket: "invoices", key: "scans/2026-11.pdf", contentBase64: "aGk=" };
    const deletion = { bucket: "invoices", objects: [{ key: "report.pdf" }] };

    expect(
      messagesOf("s3_delete_object", { ...deletion, VersionId: "3HL4kqtJlcpXroDTDmJ" }),
    ).toEqual(['Unrecognized key: "VersionId"']);
    expect(
      messagesOf("s3_delete_object", { ...deletion, versionId: "3HL4kqtJlcpXroDTDmJ" }),
    ).toEqual(['Unrecognized key: "versionId"']);
    expect(
      messagesOf("s3_put_object", {
        ...upload,
        ServerSideEncryption: "aws:kms",
        SSEKMSKeyId: "alias/invoices-key",
      }),
    ).toEqual(['Unrecognized keys: "ServerSideEncryption", "SSEKMSKeyId"']);
    expect(messagesOf("s3_put_object", { ...upload, ContentType: "application/pdf" })).toEqual([
      'Unrecognized key: "ContentType"',
    ]);
    expect(messagesOf("s3_create_bucket", { name: "orders", versioningEnabled: true })).toEqual([
      'Unrecognized key: "versioningEnabled"',
    ]);
    expect(messagesOf("s3_delete_bucket", { bucket: "orders", force: true })).toEqual([
      'Unrecognized key: "force"',
    ]);
  });

  it("checks contentType with the console header rule", () => {
    expect(
      messagesOf("s3_put_object", {
        bucket: "invoices",
        key: "notes/2026-11.txt",
        contentBase64: "aGk=",
        contentType: "テキスト",
      }),
    ).toEqual(["Use ASCII characters only: S3 sends metadata as HTTP headers."]);
  });

  it("has the 9 tools in order", () => {
    expect(S3_TOOLS.tools.map((item) => item.name)).toEqual([
      "s3_read_bucket",
      "s3_read_object",
      "s3_get_object",
      "s3_put_object",
      "s3_delete_object",
      "s3_create_bucket",
      "s3_delete_bucket",
      "s3_create_notification",
      "s3_delete_notification",
    ]);
  });

  it("refuses a FIFO target and unknown keys on the notification tools", () => {
    expect(
      messagesOf("s3_create_notification", {
        ...create,
        arn: "arn:aws:sqs:us-east-1:000000000000:q.fifo",
      }),
    ).toEqual([FIFO_NOTIFICATION_MESSAGES.sqs]);
    expect(messagesOf("s3_create_notification", { ...create, QueueArn: QUEUE_ARN })).toEqual([
      'Unrecognized key: "QueueArn"',
    ]);
    expect(messagesOf("s3_delete_notification", { bucket: BUCKET, id: "a", force: 1 })).toEqual([
      'Unrecognized key: "force"',
    ]);
  });

  it("reads an unnamed rule with its ARN as id", async () => {
    const { result } = await run(
      "s3_read_bucket",
      { method: "notifications", bucket: BUCKET },
      {
        QueueConfigurations: [queueRule()],
      },
    );
    expect(JSON.parse(result.content[0].text).rules[0].id).toBe(QUEUE_ARN);
  });

  it("creates a rule and keeps EventBridge on", async () => {
    const { result, saved } = await run(
      "s3_create_notification",
      { ...create, id: "new" },
      {
        QueueConfigurations: [{ ...queueRule("old"), Events: ["s3:ObjectRemoved:*"] }],
        EventBridgeConfiguration: {},
      },
    );
    expect(JSON.parse(result.content[0].text).id).toBe("new");
    expect(saved).toMatchObject({
      QueueConfigurations: [{ Id: "old" }, { Id: "new", QueueArn: QUEUE_ARN }],
      EventBridgeConfiguration: {},
    });
    const unnamed = await run("s3_create_notification", create, {});
    expect(JSON.parse(unnamed.result.content[0].text).id).toBe(QUEUE_ARN);
  });

  it("checks a new rule against the real rules of the bucket", async () => {
    const current = { QueueConfigurations: [queueRule("a")] };
    const duplicate = await run(
      "s3_create_notification",
      { ...create, id: "a", events: ["s3:ObjectRemoved:*"] },
      current,
    );
    expect(duplicate.result.content[0].text).toContain(
      "A notification with this name already exists.",
    );
    const overlap = await run(
      "s3_create_notification",
      { bucket: BUCKET, id: "b", destination: "sns", arn: TOPIC_ARN },
      current,
    );
    expect(overlap.result.content[0].text).toContain("Overlaps a");
    expect(overlap.saved).toBeUndefined();
    const taken = await run(
      "s3_create_notification",
      { ...create, id: QUEUE_ARN, events: ["s3:ObjectRemoved:*"] },
      { QueueConfigurations: [queueRule()] },
    );
    expect(taken.result.content[0].text).toContain("A notification with this name already exists.");
  });

  it("deletes by name, keeping EventBridge", async () => {
    const { result, saved } = await run(
      "s3_delete_notification",
      { bucket: BUCKET, id: "a" },
      { QueueConfigurations: [queueRule("a"), queueRule("b")], EventBridgeConfiguration: {} },
    );
    expect(JSON.parse(result.content[0].text).removed).toBe(1);
    expect(saved).toMatchObject({
      QueueConfigurations: [{ Id: "b" }],
      EventBridgeConfiguration: {},
    });
  });

  it("deletes every unnamed rule sharing an ARN", async () => {
    const { result, saved } = await run(
      "s3_delete_notification",
      { bucket: BUCKET, id: QUEUE_ARN },
      { QueueConfigurations: [queueRule(), queueRule(), queueRule("a")] },
    );
    expect(JSON.parse(result.content[0].text).removed).toBe(2);
    expect(saved).toMatchObject({ QueueConfigurations: [{ Id: "a" }] });
  });

  it("refuses to delete an unknown id", async () => {
    const { result, saved } = await run(
      "s3_delete_notification",
      { bucket: BUCKET, id: "nope" },
      {},
    );
    expect(result).toMatchObject({
      isError: true,
      content: [{ text: "Notification nope doesn't exist." }],
    });
    expect(saved).toBeUndefined();
  });
});
