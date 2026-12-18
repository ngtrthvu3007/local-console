import { describe, expect, it } from "vitest";
import { createQueueSchema, deadLetterSchema, sendMessageSchema } from "#services/sqs/schemas.ts";

const firstMessage = (result: { success: boolean; error?: { issues: { message: string }[] } }) =>
  result.error?.issues[0]?.message;

describe("createQueueSchema", () => {
  const check = (type: "standard" | "fifo", name: string) =>
    createQueueSchema.safeParse({
      type,
      name,
      contentBasedDedup: false,
      encryption: "sse-sqs",
      kmsKeyId: "",
    });

  it("accepts valid names", () => {
    expect(check("standard", "orders_v2-dlq").success).toBe(true);
    expect(check("fifo", "payments.fifo").success).toBe(true);
  });

  it("enforces the .fifo suffix both ways", () => {
    expect(firstMessage(check("fifo", "payments"))).toMatch(/must end with \.fifo/);
    expect(firstMessage(check("standard", "payments.fifo"))).toMatch(/Only FIFO/);
  });

  it("rejects other characters and names over 80 characters", () => {
    expect(check("standard", "orders.v2").success).toBe(false);
    expect(check("standard", "a".repeat(81)).success).toBe(false);
    expect(check("standard", "a".repeat(80)).success).toBe(true);
  });
});

describe("sendMessageSchema", () => {
  const fifo = { fifo: true, contentBasedDedup: false, maxMessageSize: 4 };

  it("requires group ID, and dedup ID unless content-based dedup is on", () => {
    const result = sendMessageSchema(fifo).safeParse({ body: "hi", groupId: "", dedupId: "" });
    const paths = result.error?.issues.map((issue) => issue.path[0]);
    expect(paths).toEqual(["groupId", "dedupId"]);
    expect(
      sendMessageSchema({ ...fifo, contentBasedDedup: true }).safeParse({
        body: "hi",
        groupId: "g",
        dedupId: "",
      }).success,
    ).toBe(true);
  });

  it("limits the body to the queue's max message size in bytes", () => {
    const standard = { ...fifo, fifo: false };
    // 2-byte UTF-8 characters: 3 characters = 6 bytes > 4
    expect(
      sendMessageSchema(standard).safeParse({ body: "ééé", groupId: "", dedupId: "" }).success,
    ).toBe(false);
    expect(
      sendMessageSchema(standard).safeParse({ body: "abcd", groupId: "", dedupId: "" }).success,
    ).toBe(true);
  });
});

describe("sendMessageSchema delay and attributes", () => {
  const standard = { fifo: false, contentBasedDedup: false, maxMessageSize: 100 };
  const message = { body: "hi", groupId: "", dedupId: "" };

  it("accepts a delay of 0 to 900 seconds and attributes", () => {
    const result = sendMessageSchema(standard).safeParse({
      ...message,
      delaySeconds: 30,
      attributes: [{ name: "type", value: "paid" }],
    });
    expect(result.data).toMatchObject({
      delaySeconds: 30,
      attributes: [{ name: "type", type: "String", value: "paid" }],
    });
    expect(sendMessageSchema(standard).safeParse({ ...message, delaySeconds: 901 }).success).toBe(
      false,
    );
  });

  it("refuses a duplicate or empty attribute name, an empty value and a text Number", () => {
    const messages = (attributes: object[]) =>
      sendMessageSchema(standard)
        .safeParse({ ...message, attributes })
        .error?.issues.map((issue) => issue.message);

    expect(
      messages([
        { name: "a", value: "1" },
        { name: "a", value: "2" },
      ]),
    ).toEqual(["Names must be unique."]);
    expect(messages([{ name: "", value: "x" }])).toEqual(["Enter a name."]);
    expect(messages([{ name: "a", value: "" }])).toEqual(["Enter a value."]);
    expect(messages([{ name: "a", type: "Number", value: "abc" }])).toEqual(["Enter a number."]);
  });

  it("still accepts what the form sends", () => {
    expect(sendMessageSchema(standard).safeParse(message).success).toBe(true);
  });
});

describe("deadLetterSchema", () => {
  it("checks the queue and receive count only when turned on", () => {
    expect(
      deadLetterSchema.safeParse({ enabled: false, deadLetterTargetArn: "", maxReceiveCount: "" })
        .success,
    ).toBe(true);
    const result = deadLetterSchema.safeParse({
      enabled: true,
      deadLetterTargetArn: "",
      maxReceiveCount: "1001",
    });
    expect(result.error?.issues.map((issue) => issue.path[0])).toEqual([
      "deadLetterTargetArn",
      "maxReceiveCount",
    ]);
  });
});

describe("createQueueSchema encryption", () => {
  it("takes SSE-SQS or SSE-KMS with a key ARN", () => {
    const base = { type: "standard", name: "orders", contentBasedDedup: false };
    expect(
      createQueueSchema.safeParse({ ...base, encryption: "sse-sqs", kmsKeyId: "" }).success,
    ).toBe(true);
    expect(
      createQueueSchema.safeParse({ ...base, encryption: "sse-kms", kmsKeyId: "k1" }).success,
    ).toBe(false);
  });
});
