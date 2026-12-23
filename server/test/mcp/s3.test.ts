import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  CREATE_BUCKET_DEFAULTS,
  BLOCK_PUBLIC_ACCESS_NOTE,
  FIFO_NOTIFICATION_MESSAGES,
  DEFAULT_PRESIGN_EXPIRY,
  LIFECYCLE_DEFAULTS,
  MAX_KEYS_PER_PAGE,
  PRESIGN_SIGNATURE_NOTE,
  UPLOAD_ENCRYPTION_DEFAULTS,
} from "@localconsole/core/s3";
import { APP_DATA_WARNING } from "../../src/mcp/constants.ts";
import { S3_TOOLS } from "../../src/mcp/tools/s3.ts";
import { CREATES, DESTROYS } from "../../src/mcp/tool.ts";
import { toolKit } from "./toolKit.ts";

const { tool, namesWith, messagesOf, handlerOf, run: kitRun } = toolKit(S3_TOOLS);

const QUEUE_ARN = "arn:aws:sqs:us-east-1:000000000000:orders";
const TOPIC_ARN = "arn:aws:sns:us-east-1:000000000000:orders";
const BUCKET = "invoices";

async function run(name: string, input: unknown, current: object, s3Fake: object = {}) {
  const saved: object[] = [];
  const result = await kitRun(name, input, {
    s3: {
      getBucketNotifications: async () => current,
      getVersioning: async () => "Enabled",
      saveBucketNotifications: async (_bucket: string, configuration: object) => {
        saved.push(configuration);
      },
      ...s3Fake,
    },
    sqs: { getQueue: async (queue: string) => ({ arn: QUEUE_ARN.replace("orders", queue) }) },
    sns: { getTopic: async (topic: string) => ({ arn: TOPIC_ARN.replace("orders", topic) }) },
  });
  return { result, saved: saved[0] };
}

const queueRule = (Id?: string) => ({ Id, QueueArn: QUEUE_ARN, Events: ["s3:ObjectCreated:*"] });
const create = { bucket: BUCKET, destination: "sqs", target: QUEUE_ARN };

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

  it("takes a bucket by name or ARN", () => {
    for (const bucket of ["orders", "arn:aws:s3:::orders"]) {
      expect(tool("s3_read_bucket").inputSchema.parse({ method: "get", bucket })).toMatchObject({
        bucket: "orders",
      });
      expect(tool("s3_delete_bucket").inputSchema.parse({ bucket })).toMatchObject({
        bucket: "orders",
      });
    }
    expect(messagesOf("s3_delete_bucket", { bucket: "arn:aws:s3:::" })).toEqual([
      "Enter a bucket name.",
    ]);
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

  it("tells agents about contentType, truncated lists and partial bucket saves", () => {
    expect(tool("s3_put_object").description).toContain(
      "Set contentType for web files; without it Floci stores application/octet-stream.",
    );
    expect(tool("s3_read_object").description).toContain(
      `up to ${MAX_KEYS_PER_PAGE} entries; truncated: true means narrow with prefix or search.`,
    );
    expect(tool("s3_update_bucket").description).toContain(
      "if a field fails, earlier fields stay saved (read the bucket again).",
    );
  });

  it("warns that object content and metadata are app data", () => {
    expect(tool("s3_read_object").description).toContain(APP_DATA_WARNING);
    expect(tool("s3_get_object").description).toContain(APP_DATA_WARNING);
  });

  it("states the Block Public Access note and the notification rules", () => {
    expect(tool("s3_update_bucket").description).toContain(BLOCK_PUBLIC_ACCESS_NOTE);
    expect(tool("s3_create_notification").description).toContain("must exist");
    expect(tool("s3_create_notification").description).toContain(
      "S3 refuses every rule create or delete on the bucket while a rule that stays has a missing target: recreate missing targets with the same name first, then delete unneeded rules with s3_delete_notification.",
    );
    expect(tool("s3_create_notification").description).toContain(
      "FIFO queues and topics are refused.",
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
      "s3_transfer_object",
      "s3_update_object",
      "s3_restore_version",
      "s3_empty_bucket",
      "s3_delete_bucket",
      "s3_update_bucket",
      "s3_delete_notification",
      "s3_delete_lifecycle_rule",
      "s3_abort_multipart_upload",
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
    expect(messagesOf("s3_create_bucket", { bucket: "Bad_Name" })).toEqual([
      "Use only lowercase letters, numbers, dots (.) and hyphens (-), and start and end with a letter or number.",
    ]);
    expect(
      messagesOf("s3_create_bucket", {
        bucket: "orders",
        tags: [
          { key: "env", value: "dev" },
          { key: "env", value: "test" },
        ],
      }),
    ).toEqual(["Tag keys must be unique."]);
    expect(tool("s3_create_bucket").inputSchema.parse({ bucket: "orders" })).toEqual({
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
    expect(
      issuesOf("s3_create_bucket", { bucket: "orders", kmsKeyId: "alias/orders-key" }),
    ).toEqual(refusal);
    expect(
      issuesOf("s3_put_object", {
        ...upload,
        encryption: "sse-kms",
        kmsKeyId: "alias/invoices-key",
      }),
    ).toBeUndefined();
    expect(
      issuesOf("s3_create_bucket", {
        bucket: "orders",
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
    expect(messagesOf("s3_create_bucket", { bucket: "orders", versioningEnabled: true })).toEqual([
      'Unrecognized key: "versioningEnabled"',
    ]);
    expect(messagesOf("s3_delete_bucket", { bucket: "orders", force: true })).toEqual([
      'Unrecognized key: "force"',
    ]);
  });

  it("refuses a transfer the console form refuses", async () => {
    const refusal = async (input: object) =>
      (await run("s3_transfer_object", { bucket: BUCKET, ...input }, {})).result.content[0].text;

    expect(
      await refusal({
        keys: ["a/b.txt"],
        prefix: "a/",
        destinationBucket: BUCKET,
        destinationFolder: "a",
      }),
    ).toContain("Pick a different destination.");
    expect(await refusal({ keys: ["a/b.txt"] })).toContain(
      "destinationBucket: Send a valid value for destinationBucket.",
    );
    expect(await refusal({ keys: ["a/b.txt"], prefix: "c/", destinationBucket: "x" })).toBe(
      "Key a/b.txt isn't under prefix c/.",
    );
    expect(await refusal({ keys: ["a/b.txt"], prefix: "a/", newName: "b.txt" })).toContain(
      "Enter a different name.",
    );
    expect(await refusal({ keys: ["a", "b"], newName: "c" })).toBe(
      "newName needs exactly one key.",
    );
  });

  it("refuses newName together with a destination or move", async () => {
    const refusal = async (input: object) =>
      (
        await run(
          "s3_transfer_object",
          { bucket: BUCKET, keys: ["a.txt"], newName: "b.txt", ...input },
          {},
        )
      ).result.content[0].text;

    const message =
      "newName renames in place: leave destinationBucket, destinationFolder and move out.";
    expect(await refusal({ destinationBucket: "other" })).toBe(message);
    expect(await refusal({ destinationFolder: "dest" })).toBe(message);
    expect(await refusal({ move: false })).toBe(message);
    expect(await refusal({ move: true })).toBe(message);
  });

  it.each([
    ["a file", ["src/a.txt"], "b.txt", "src/b.txt"],
    ["a folder", ["src/"], "lib", "lib/"],
  ])("doesn't rename over %s that is already there", async (_what, keys, newName, existing) => {
    const transfers: unknown[] = [];
    const fake = {
      listObjectRows: async () => ({ rows: [{ key: existing }], truncated: false }),
      transferObjects: async (...args: unknown[]) => void transfers.push(args),
    };
    const { result } = await run("s3_transfer_object", { bucket: BUCKET, keys, newName }, {}, fake);

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(
      `${existing} already exists: delete it first, or send another newName.`,
    );
    expect(transfers).toEqual([]);
  });

  it("finds the folder of the key it renames", async () => {
    const transfers: unknown[] = [];
    const transferObjects = async (_bucket: string, input: unknown) => {
      transfers.push(input);
      return { count: 1, failures: [] };
    };
    const rename = { bucket: BUCKET, keys: ["src/a.txt"], newName: "b.txt" };
    const listObjectRows = async () => ({ rows: [{ key: "src/b.txt.bak" }], truncated: false });
    await run("s3_transfer_object", rename, {}, { transferObjects, listObjectRows });

    expect(transfers).toEqual([
      expect.objectContaining({
        sourcePrefix: "src/",
        newName: "b.txt",
        destinationBucket: BUCKET,
        destinationPrefix: "src/",
        move: true,
      }),
    ]);
  });

  it("refuses newName on a key that isn't a direct child of prefix", async () => {
    const refusal = async (input: object) =>
      (await run("s3_transfer_object", { bucket: BUCKET, newName: "b.txt", ...input }, {})).result
        .content[0].text;

    const message =
      "newName renames one item directly under prefix: set prefix to the folder that contains the key.";
    expect(await refusal({ keys: ["src/deep/a.txt"], prefix: "src/" })).toBe(message);
    expect(await refusal({ keys: ["src/"], prefix: "src/" })).toBe(message);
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

  it("has the tools in order", () => {
    expect(S3_TOOLS.tools.map((item) => item.name)).toEqual([
      "s3_read_bucket",
      "s3_read_object",
      "s3_get_object",
      "s3_presign_object",
      "s3_put_object",
      "s3_create_folder",
      "s3_delete_object",
      "s3_transfer_object",
      "s3_update_object",
      "s3_restore_version",
      "s3_create_bucket",
      "s3_empty_bucket",
      "s3_delete_bucket",
      "s3_update_bucket",
      "s3_create_notification",
      "s3_delete_notification",
      "s3_create_lifecycle_rule",
      "s3_delete_lifecycle_rule",
      "s3_abort_multipart_upload",
    ]);
  });

  it("needs a setting and a valid versioning status on s3_update_bucket", () => {
    expect(messagesOf("s3_update_bucket", { bucket: "orders" })).toEqual([
      "Send at least one setting to change.",
    ]);
    expect(
      tool("s3_update_bucket").inputSchema.safeParse({
        bucket: "orders",
        versioning: { status: "Disabled" },
      }).success,
    ).toBe(false);
    expect(
      tool("s3_update_bucket").inputSchema.safeParse({
        bucket: "orders",
        versioning: { status: "Enabled" },
      }).success,
    ).toBe(true);
    expect(tool("s3_update_bucket").annotations).toEqual(DESTROYS);
  });

  it("refuses a FIFO target and unknown keys on the notification tools", async () => {
    const fifo = await run(
      "s3_create_notification",
      { ...create, target: "arn:aws:sqs:us-east-1:000000000000:q.fifo" },
      {},
    );
    expect(fifo.result.content[0].text).toContain(FIFO_NOTIFICATION_MESSAGES.sqs);
    expect(fifo.saved).toBeUndefined();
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
    const { id } = JSON.parse(unnamed.result.content[0].text);
    expect(id).not.toBe(QUEUE_ARN);
    expect(unnamed.saved).toMatchObject({ QueueConfigurations: [{ Id: id }] });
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
      { bucket: BUCKET, id: "b", destination: "sns", target: TOPIC_ARN },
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

describe("s3_create_folder", () => {
  it("creates the folder key under the prefix and links to that prefix", async () => {
    const created: string[] = [];
    const callback = handlerOf("s3_create_folder", {
      s3: { createFolder: async (_bucket: string, key: string) => created.push(key) },
    });

    const result = await callback({ bucket: BUCKET, prefix: "in/", folder: "2026" });

    expect(created).toEqual(["in/2026/"]);
    expect(JSON.stringify(result)).toContain("in/2026/");
    created.length = 0;
    const bare = await callback({ bucket: BUCKET, prefix: "in", folder: "2026" });
    expect(created).toEqual(["in/2026/"]);
    expect(bare.structuredContent).toEqual({
      key: "in/2026/",
      consoleUrl: "/s3/buckets/invoices?prefix=in%2F",
    });
    const root = await callback({ bucket: BUCKET, prefix: "", folder: "2026" });
    expect(root.structuredContent).toEqual({
      key: "2026/",
      consoleUrl: "/s3/buckets/invoices",
    });
    expect(messagesOf("s3_create_folder", { bucket: BUCKET, folder: "a/b" })).toEqual([
      `Names can't contain "/".`,
    ]);
  });
});

describe("s3_update_object", () => {
  it("needs at least one change", () => {
    expect(messagesOf("s3_update_object", { bucket: BUCKET, key: "a" })).toEqual([
      "Set at least one of tags, contentType or metadata.",
    ]);
  });

  it("accepts an empty tags list or an empty contentType as a change", () => {
    expect(messagesOf("s3_update_object", { bucket: BUCKET, key: "a", tags: [] })).toBeUndefined();
    expect(
      messagesOf("s3_update_object", { bucket: BUCKET, key: "a", contentType: "" }),
    ).toBeUndefined();
  });
});

describe("s3_update_object tags", () => {
  it("refuses an 11th tag", () => {
    const tags = Array.from({ length: 11 }, (_, i) => ({ key: `k${i}`, value: "" }));
    expect(messagesOf("s3_update_object", { bucket: BUCKET, key: "a", tags })).toEqual([
      "An object can have up to 10 tags.",
    ]);
  });
});

describe("s3_restore_version", () => {
  it("needs a version ID", () => {
    const input = { bucket: BUCKET, key: "a", versionId: "" };
    expect(messagesOf("s3_restore_version", input)).toEqual(["Enter a version ID."]);
  });

  it("overwrites the null version of a suspended bucket, so it is destructive", () => {
    expect(tool("s3_restore_version").annotations).toEqual(DESTROYS);
  });
});

describe("s3_update_bucket cors", () => {
  const rule = { AllowedMethods: ["GET"], AllowedOrigins: ["*"] };

  it("refuses an invalid rule with the console message", () => {
    expect(
      messagesOf("s3_update_bucket", { bucket: BUCKET, cors: [{ ...rule, AllowedMethods: [] }] }),
    ).toEqual(['"AllowedMethods" can\'t be empty.']);
    expect(messagesOf("s3_update_bucket", { bucket: BUCKET, cors: [] })).toEqual([
      "Add at least one rule.",
    ]);
    expect(
      messagesOf("s3_update_bucket", {
        bucket: BUCKET,
        cors: [{ ...rule, ExposeHeaders: "ETag" }],
      }),
    ).toEqual(['"ExposeHeaders" must be a list of strings.']);
  });

  it("accepts null to clear", () => {
    const input = { bucket: BUCKET, cors: null };
    expect(tool("s3_update_bucket").inputSchema.safeParse(input).success).toBe(true);
  });
});

describe("lifecycle rule tools", () => {
  const expireLogs = { ID: "expire-logs", Status: "Enabled", Expiration: { Days: 30 } };
  const abortUploads = {
    ID: "abort-uploads",
    Status: "Enabled",
    AbortIncompleteMultipartUpload: { DaysAfterInitiation: 7 },
  };

  async function runLifecycle(name: string, input: unknown, rules: object[]) {
    const saved: object[][] = [];
    const result = await kitRun(name, input, {
      s3: {
        getLifecycleRules: async () => rules,
        saveLifecycleRules: async (_bucket: string, next: object[]) => saved.push(next),
      },
    });
    return { result, saved: saved[0] };
  }

  it("fills the console defaults and refuses what the console refuses", () => {
    expect(
      tool("s3_create_lifecycle_rule").inputSchema.parse({
        bucket: BUCKET,
        id: "tmp",
        expireDays: "1",
      }),
    ).toEqual({
      bucket: BUCKET,
      id: "tmp",
      prefix: LIFECYCLE_DEFAULTS.prefix,
      status: LIFECYCLE_DEFAULTS.status,
      expireDays: 1,
      deleteExpiredMarkers: LIFECYCLE_DEFAULTS.deleteExpiredMarkers,
    });
    expect(
      messagesOf("s3_create_lifecycle_rule", { bucket: BUCKET, id: "", expireDays: "1" }),
    ).toEqual(["Enter a rule name."]);
    expect(messagesOf("s3_create_lifecycle_rule", { bucket: BUCKET, id: "tmp" })).toEqual([
      "Set at least one action.",
    ]);
    expect(
      messagesOf("s3_create_lifecycle_rule", { bucket: BUCKET, id: "tmp", abortDays: "0" }),
    ).toEqual(["Enter a whole number of days, 1 or more."]);
    expect(
      messagesOf("s3_create_lifecycle_rule", {
        bucket: BUCKET,
        id: "tmp",
        expireDays: "30",
        deleteExpiredMarkers: true,
      }),
    ).toEqual(["Can't be combined with expiring current versions."]);
    expect(
      messagesOf("s3_create_lifecycle_rule", {
        bucket: BUCKET,
        id: "tmp",
        expireDays: "30",
        Expiration: { Days: 30 },
      }),
    ).toEqual(['Unrecognized key: "Expiration"']);
    expect(messagesOf("s3_delete_lifecycle_rule", { bucket: BUCKET, id: "a", force: 1 })).toEqual([
      'Unrecognized key: "force"',
    ]);
  });

  it("adds the rule after the rules the bucket already has", async () => {
    const { result, saved } = await runLifecycle(
      "s3_create_lifecycle_rule",
      { bucket: BUCKET, id: "expire-tmp", prefix: "tmp/", expireDays: "1" },
      [expireLogs],
    );

    expect(JSON.parse(result.content[0].text).id).toBe("expire-tmp");
    expect(saved).toEqual([
      expireLogs,
      {
        ID: "expire-tmp",
        Status: "Enabled",
        Filter: { Prefix: "tmp/" },
        Expiration: { Days: 1 },
        NoncurrentVersionExpiration: undefined,
        AbortIncompleteMultipartUpload: undefined,
      },
    ]);
  });

  it("refuses a name the bucket already uses, with the console message", async () => {
    const { result, saved } = await runLifecycle(
      "s3_create_lifecycle_rule",
      { bucket: BUCKET, id: "expire-logs", abortDays: "7" },
      [expireLogs],
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("A rule with this name already exists.");
    expect(saved).toBeUndefined();
  });

  it("deletes by name and saves an empty list for the last rule", async () => {
    const one = await runLifecycle(
      "s3_delete_lifecycle_rule",
      { bucket: BUCKET, id: "expire-logs" },
      [expireLogs, abortUploads],
    );
    const last = await runLifecycle(
      "s3_delete_lifecycle_rule",
      { bucket: BUCKET, id: "expire-logs" },
      [expireLogs],
    );

    expect(JSON.parse(one.result.content[0].text).deleted).toBe("expire-logs");
    expect(one.saved).toEqual([abortUploads]);
    expect(last.saved).toEqual([]);
  });

  it("refuses to delete an unknown name", async () => {
    const { result, saved } = await runLifecycle(
      "s3_delete_lifecycle_rule",
      { bucket: BUCKET, id: "nope" },
      [expireLogs],
    );

    expect(result).toMatchObject({
      isError: true,
      content: [{ text: "Lifecycle rule nope doesn't exist." }],
    });
    expect(saved).toBeUndefined();
  });
});

describe("per-bucket queue", () => {
  const rule = (id: string) => ({ bucket: BUCKET, id, expireDays: "1" });

  function sharedLifecycle(failFirstSave = false) {
    let stored: { ID?: string }[] = [];
    let saves = 0;
    const tick = () => new Promise((resolve) => setTimeout(resolve, 1));
    return {
      get stored() {
        return stored;
      },
      fake: {
        getLifecycleRules: async () => {
          const snapshot = stored;
          await tick();
          return snapshot;
        },
        saveLifecycleRules: async (_bucket: string, rules: { ID?: string }[]) => {
          await tick();
          if (failFirstSave && saves++ === 0) throw new Error("S3 down");
          stored = rules;
        },
      },
    };
  }

  it("keeps both rules when two creates run in parallel on one bucket", async () => {
    const s3 = sharedLifecycle();
    await Promise.all([
      run("s3_create_lifecycle_rule", rule("a"), {}, s3.fake),
      run("s3_create_lifecycle_rule", rule("b"), {}, s3.fake),
    ]);

    expect(s3.stored.map((item) => item.ID)).toEqual(["a", "b"]);
  });

  it("lets the next call save after a call failed, and returns the first error", async () => {
    const s3 = sharedLifecycle(true);
    const [first, second] = await Promise.all([
      run("s3_create_lifecycle_rule", rule("a"), {}, s3.fake),
      run("s3_create_lifecycle_rule", rule("b"), {}, s3.fake),
    ]);

    expect(first.result.content[0].text).toContain("S3 down");
    expect(second.result.isError).toBeUndefined();
    expect(s3.stored.map((item) => item.ID)).toEqual(["b"]);
  });

  it("keeps both changes when two updates of one object run in parallel", async () => {
    let stored = { ContentType: "text/plain", Metadata: {} as Record<string, string> };
    const tick = () => new Promise((resolve) => setTimeout(resolve, 1));
    const fake = {
      headObject: async () => {
        const snapshot = stored;
        await tick();
        return snapshot;
      },
      editMetadata: async (
        _bucket: string,
        input: { contentType: string; metadata: Record<string, string> },
      ) => {
        await tick();
        stored = { ContentType: input.contentType, Metadata: input.metadata };
      },
    };
    await Promise.all([
      run("s3_update_object", { bucket: BUCKET, key: "a", contentType: "image/png" }, {}, fake),
      run(
        "s3_update_object",
        { bucket: BUCKET, key: "a", metadata: [{ key: "owner", value: "me" }] },
        {},
        fake,
      ),
    ]);

    expect(stored).toEqual({ ContentType: "image/png", Metadata: { owner: "me" } });
  });
});

describe("s3_update_bucket eventBridge", () => {
  it("turns EventBridge on and keeps the rules", async () => {
    const { result, saved } = await run(
      "s3_update_bucket",
      { bucket: BUCKET, eventBridge: true },
      { QueueConfigurations: [queueRule("a")] },
    );

    expect(saved).toMatchObject({
      QueueConfigurations: [{ Id: "a", QueueArn: QUEUE_ARN }],
      EventBridgeConfiguration: {},
    });
    expect(JSON.parse(result.content[0].text).eventBridge).toBe(true);
  });

  it("turns EventBridge off and keeps the rules", async () => {
    const { result, saved } = await run(
      "s3_update_bucket",
      { bucket: BUCKET, eventBridge: false },
      { QueueConfigurations: [queueRule("a")], EventBridgeConfiguration: {} },
    );

    expect(saved).toMatchObject({ QueueConfigurations: [{ Id: "a", QueueArn: QUEUE_ARN }] });
    expect(saved).not.toHaveProperty("EventBridgeConfiguration");
    expect(JSON.parse(result.content[0].text).eventBridge).toBe(false);
  });

  it("saves nothing when EventBridge is already in the requested state", async () => {
    const { saved } = await run(
      "s3_update_bucket",
      { bucket: BUCKET, eventBridge: true },
      { EventBridgeConfiguration: {} },
    );

    expect(saved).toBeUndefined();
  });
});

describe("s3_update_bucket tags and policy", () => {
  const bucket = "orders";
  const messages = (input: object) => messagesOf("s3_update_bucket", { bucket, ...input });

  it("refuses an aws: tag key and a duplicate key", () => {
    expect(messages({ tags: [{ key: "aws:team", value: "a" }] })).toEqual([
      "Tag keys can't start with aws:.",
    ]);
    expect(
      messages({
        tags: [
          { key: "env", value: "a" },
          { key: "env", value: "b" },
        ],
      }),
    ).toEqual(["Tag keys must be unique."]);
  });

  it("refuses a non-object policy and accepts null", () => {
    expect(messages({ policy: "not json" })).toEqual([
      "Invalid input: expected object, received string",
    ]);
    expect(messages({ policy: [] })).toEqual(["Invalid input: expected object, received array"]);
    expect(messages({ policy: null })).toBeUndefined();
  });
});

describe("s3_update_bucket save order", () => {
  it("saves the policy first, so a refused policy leaves the tags unsaved", async () => {
    const saves: string[] = [];
    const refused = Object.assign(new Error("Access Denied"), { name: "AccessDenied" });
    const { result } = await run(
      "s3_update_bucket",
      {
        bucket: BUCKET,
        tags: [{ key: "a", value: "1" }],
        policy: {
          Version: "2012-10-17",
          Statement: [{ Effect: "Allow", Principal: "*", Action: "s3:GetObject", Resource: "*" }],
        },
      },
      {},
      {
        saveBucketPolicy: async () => {
          saves.push("policy");
          throw refused;
        },
        saveBucketTags: async () => {
          saves.push("tags");
        },
      },
    );
    expect(result.isError).toBe(true);
    expect(saves).toEqual(["policy"]);
  });
});

describe("s3_presign_object", () => {
  const messages = (input: object) =>
    messagesOf("s3_presign_object", { bucket: BUCKET, key: "a.txt", ...input });

  it("creates, so read_only leaves it out", () => {
    expect(tool("s3_presign_object").annotations).toEqual(CREATES);
    expect(tool("s3_presign_object").description).toContain(PRESIGN_SIGNATURE_NOTE);
  });

  it("takes an expiry from the console list, as a number or as text", () => {
    expect(messages({ expiresIn: 3600 })).toBeUndefined();
    expect(messages({ expiresIn: "3600" })).toBeUndefined();
    expect(messages({ expiresIn: "5" })).toHaveLength(1);
    expect(messages({ method: "DELETE" })).toHaveLength(1);
    expect(tool("s3_presign_object").inputSchema.parse({ bucket: BUCKET, key: "a.txt" })).toEqual({
      bucket: BUCKET,
      key: "a.txt",
      method: "GET",
      expiresIn: Number(DEFAULT_PRESIGN_EXPIRY.value),
    });
  });

  it.each([
    ["the bucket", { bucket: false, status: 404 }, undefined, `Bucket ${BUCKET} not found.`],
    [
      "the object",
      { bucket: true, status: 404 },
      undefined,
      `Object a.txt doesn't exist in bucket ${BUCKET}.`,
    ],
    [
      "the version",
      { bucket: true, status: 404 },
      "v1",
      `Version v1 of object a.txt not found in bucket ${BUCKET}.`,
    ],
    [
      "a malformed version",
      { bucket: true, status: 400 },
      "v1",
      `Version v1 of object a.txt not found in bucket ${BUCKET}.`,
    ],
  ])("says %s is missing", async (_what, floci, versionId, message) => {
    const failWith = (httpStatusCode: number) =>
      Object.assign(new Error("UnknownError"), { name: "Unknown", $metadata: { httpStatusCode } });
    const fake = {
      headObject: async () => {
        throw failWith(floci.status);
      },
      headBucket: async () => {
        if (!floci.bucket) throw failWith(404);
      },
    };
    const { result } = await run(
      "s3_get_object",
      { bucket: BUCKET, key: "a.txt", versionId },
      {},
      fake,
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(message);
  });

  it("checks that the object exists before signing a GET", async () => {
    const missing = Object.assign(new Error("Not Found"), { $metadata: { httpStatusCode: 404 } });
    const signed: object[] = [];
    const fake = {
      headBucket: async () => undefined,
      headObject: async () => {
        throw missing;
      },
      presign: async (options: object) => {
        signed.push(options);
        return "http://signed";
      },
    };
    const get = await run("s3_presign_object", { bucket: BUCKET, key: "a.txt" }, {}, fake);
    expect(get.result.isError).toBe(true);
    expect(get.result.content[0].text).toBe(`Object a.txt doesn't exist in bucket ${BUCKET}.`);
    expect(signed).toEqual([]);

    const put = await run(
      "s3_presign_object",
      { bucket: BUCKET, key: "a.txt", method: "PUT", expiresIn: 60 },
      {},
      fake,
    );
    expect(put.result.isError).toBeFalsy();
    expect(signed).toEqual([{ bucket: BUCKET, key: "a.txt", method: "PUT", expiresIn: 60 }]);
  });
});

describe("s3_empty_bucket and s3_abort_multipart_upload", () => {
  it("are destructive", () => {
    expect(tool("s3_empty_bucket").annotations).toEqual(DESTROYS);
    expect(tool("s3_abort_multipart_upload").annotations).toEqual(DESTROYS);
  });

  it("needs at least one upload with its key and upload ID", () => {
    const messages = (uploads: unknown) =>
      messagesOf("s3_abort_multipart_upload", { bucket: BUCKET, uploads });
    expect(messages([])).toHaveLength(1);
    expect(messages([{ key: "big.zip" }])).toHaveLength(1);
    expect(messages([{ key: "big.zip", uploadId: "u1" }])).toBeUndefined();
  });

  it("aborts the uploads sent and counts them", async () => {
    const aborted: object[] = [];
    const uploads = [{ key: "big.zip", uploadId: "u1" }];
    const { result } = await run(
      "s3_abort_multipart_upload",
      { bucket: BUCKET, uploads },
      {},
      {
        abortMultipartUploads: async (bucket: string, sent: object[]) => {
          aborted.push({ bucket, sent });
        },
      },
    );
    expect(result.isError).toBeFalsy();
    expect(aborted).toEqual([{ bucket: BUCKET, sent: uploads }]);
    expect(JSON.parse(result.content[0].text)).toMatchObject({ count: 1 });
  });

  it("names the upload that is gone and aborts the others", async () => {
    const { result } = await run(
      "s3_abort_multipart_upload",
      {
        bucket: BUCKET,
        uploads: [
          { key: "gone.zip", uploadId: "u0" },
          { key: "big.zip", uploadId: "u1" },
        ],
      },
      {},
      {
        abortMultipartUploads: async (_bucket: string, [{ uploadId }]: { uploadId: string }[]) => {
          if (uploadId === "u0") throw new Error("NoSuchUpload");
        },
      },
    );
    expect(result.isError).toBe(true);
    expect(JSON.parse(result.content[0].text)).toMatchObject({
      count: 1,
      failures: ["gone.zip: NoSuchUpload"],
    });
  });
});

describe("S3 names, ARNs and results", () => {
  const advertised = (name: string) =>
    (z.toJSONSchema(tool(name).inputSchema, { io: "input" }) as any).properties;

  it("advertises the nouns of the resources", () => {
    expect(advertised("s3_create_bucket").bucket).toBeDefined();
    expect(advertised("s3_create_bucket").name).toBeUndefined();
    expect(advertised("s3_create_folder").folder).toBeDefined();
    expect(advertised("s3_create_folder").name).toBeUndefined();
    expect(advertised("s3_create_notification").target.description).toContain("Name or ARN");
    expect(advertised("s3_create_notification").arn).toBeUndefined();
  });

  it("turns the name of the target into its ARN by destination", async () => {
    const services = {
      s3: {
        getBucketNotifications: async () => ({}),
        saveBucketNotifications: async (_bucket: string, configuration: object) => {
          saved.push(configuration);
        },
      },
      sqs: {
        getQueue: async (name: string) => ({ arn: `arn:aws:sqs:us-east-1:000000000000:${name}` }),
      },
      sns: {
        getTopic: async (name: string) => ({ arn: `arn:aws:sns:us-east-1:000000000000:${name}` }),
      },
      lambda: {
        getFunction: async (name: string) => ({
          Configuration: { FunctionArn: `arn:aws:lambda:us-east-1:000000000000:function:${name}` },
        }),
      },
    };
    const saved: object[] = [];
    const send = (destination: string, target: string) =>
      kitRun("s3_create_notification", { bucket: BUCKET, destination, target }, services);

    await send("sqs", "orders");
    await send("sns", "orders");
    await send("lambda", "resize");
    await send("sqs", QUEUE_ARN);

    expect(saved).toMatchObject([
      { QueueConfigurations: [{ QueueArn: "arn:aws:sqs:us-east-1:000000000000:orders" }] },
      { TopicConfigurations: [{ TopicArn: "arn:aws:sns:us-east-1:000000000000:orders" }] },
      {
        LambdaFunctionConfigurations: [
          { LambdaFunctionArn: "arn:aws:lambda:us-east-1:000000000000:function:resize" },
        ],
      },
      { QueueConfigurations: [{ QueueArn: QUEUE_ARN }] },
    ]);
  });

  it("returns the object with camelCase fields and without empty ones", async () => {
    const { result } = await run(
      "s3_read_object",
      { method: "get", bucket: BUCKET, key: "a.json" },
      {},
      {
        headObject: async () => ({
          $metadata: {},
          ContentLength: 2,
          ContentType: "application/json",
          ETag: '"abc"',
          LastModified: new Date("2026-01-02T03:04:05Z"),
          Metadata: {},
        }),
        getObjectTags: async () => [],
      },
    );

    expect(JSON.parse(result.content[0].text)).toEqual({
      key: "a.json",
      size: 2,
      contentType: "application/json",
      eTag: '"abc"',
      lastModified: "2026-01-02T03:04:05.000Z",
      consoleUrl: expect.any(String),
    });
  });

  it("returns the history with camelCase fields", async () => {
    const { result } = await run(
      "s3_read_object",
      { method: "history", bucket: BUCKET, key: "a" },
      {},
      {
        getObjectHistory: async () => [
          {
            Key: "a",
            VersionId: "v2",
            IsLatest: true,
            isDeleteMarker: true,
            LastModified: new Date(0),
          },
          {
            Key: "a",
            VersionId: "v1",
            IsLatest: false,
            isDeleteMarker: false,
            Size: 3,
            ETag: '"x"',
          },
        ],
      },
    );

    expect(JSON.parse(result.content[0].text).items).toEqual([
      {
        versionId: "v2",
        isLatest: true,
        isDeleteMarker: true,
        lastModified: "1970-01-01T00:00:00.000Z",
      },
      { versionId: "v1", isLatest: false, isDeleteMarker: false, size: 3, eTag: '"x"' },
    ]);
  });

  it("returns lifecycle rules with camelCase fields", async () => {
    const { result } = await run(
      "s3_read_bucket",
      { method: "lifecycle", bucket: BUCKET },
      {},
      {
        getLifecycleRules: async () => [
          { ID: "old", Status: "Enabled", Filter: { Prefix: "logs/" }, Expiration: { Days: 30 } },
        ],
      },
    );

    expect(JSON.parse(result.content[0].text).rules).toEqual([
      {
        id: "old",
        status: "Enabled",
        prefix: "logs/",
        actions: [expect.stringContaining("30")],
      },
    ]);
  });

  it("returns the policy as an object", async () => {
    const policy = { Version: "2012-10-17", Statement: [] };
    const { result } = await run(
      "s3_read_bucket",
      { method: "policy", bucket: BUCKET },
      {},
      {
        getBucketPolicy: async () => JSON.stringify(policy),
      },
    );

    expect(JSON.parse(result.content[0].text).policy).toEqual(policy);
  });
});

describe("s3_update_object metadata", () => {
  it.each([
    ["rows", [{ key: "team", value: "web" }]],
    ["the object s3_read_object returns", { team: "web" }],
  ])("takes %s", async (_form, metadata) => {
    const edits: object[] = [];
    const { result } = await run(
      "s3_update_object",
      { bucket: BUCKET, key: "a.txt", metadata },
      {},
      {
        headObject: async () => ({ ContentType: "text/plain" }),
        editMetadata: async (_bucket: string, edit: object) => void edits.push(edit),
      },
    );

    expect(result.isError, result.content[0].text).toBeFalsy();
    expect(edits).toMatchObject([{ metadata: { team: "web" } }]);
  });
});

describe("s3_delete_bucket on a bucket with objects", () => {
  const notEmpty = Object.assign(new Error("The bucket you tried to delete is not empty"), {
    name: "BucketNotEmpty",
  });

  it("says how to delete it", async () => {
    const result = await kitRun(
      "s3_delete_bucket",
      { bucket: BUCKET },
      { s3: { deleteBucket: async () => Promise.reject(notEmpty) } },
    );

    expect(result.content[0].text).toBe(
      "BucketNotEmpty: The bucket you tried to delete is not empty. Send emptyFirst: true to delete its objects first.",
    );
  });

  it("doesn't tell to send emptyFirst when it was sent", async () => {
    const result = await kitRun(
      "s3_delete_bucket",
      { bucket: BUCKET, emptyFirst: true },
      { s3: { deleteBucket: async () => Promise.reject(notEmpty) } },
    );

    expect(result.content[0].text).toBe(
      "BucketNotEmpty: The bucket you tried to delete is not empty",
    );
  });
});

describe("a missing bucket", () => {
  const missing = Object.assign(new Error("Not Found"), {
    name: "NoSuchBucket",
    $metadata: { httpStatusCode: 404 },
  });
  const fail = async () => {
    throw missing;
  };
  const buckets = {
    headObject: fail,
    headBucket: fail,
    getBucketLocation: fail,
    getVersioning: fail,
    getBucketEncryption: fail,
    getBucketTags: fail,
    getBucketRegion: fail,
    listObjectRows: fail,
    listBuckets: async () => [{ Name: "orders" }, { Name: "billing" }],
  };
  const suggestion = "Bucket orders-b not found. Did you mean: orders?";

  it.each([
    ["s3_get_object", { bucket: "orders-b", key: "a.txt" }],
    ["s3_read_bucket", { method: "get", bucket: "orders-b" }],
    ["s3_read_object", { method: "list", bucket: "orders-b" }],
  ])("suggests the close names in %s", async (name, input) => {
    const { result } = await run(name, input, {}, buckets);

    expect(result.content[0].text).toContain(suggestion);
  });
});
