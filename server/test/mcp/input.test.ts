import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  awsPageShape,
  epochMsToIso,
  pageShape,
  required,
  withAliases,
} from "../../src/mcp/input.ts";

describe("required", () => {
  it("returns a value that is there", () => {
    expect(required("orders", "bucket")).toBe("orders");
  });

  it("asks for a missing value by name", () => {
    expect(() => required(undefined, "bucket")).toThrow("Enter bucket.");
  });
});

describe("awsPageShape", () => {
  it("takes any string as nextToken, where pageShape wants an offset", () => {
    const token = "f/38093839803/s";
    expect(awsPageShape.nextToken.safeParse(token).success).toBe(true);
    expect(pageShape.nextToken.safeParse(token).success).toBe(false);
    expect(awsPageShape.nextToken.safeParse(undefined).success).toBe(true);
  });

  it("limits the page like pageShape", () => {
    expect(awsPageShape.limit).toBe(pageShape.limit);
  });
});

describe("withAliases", () => {
  const schema = withAliases(
    z.strictObject({
      queue: z.string(),
      messages: z.array(z.strictObject({ messageId: z.string() })).optional(),
    }),
    { name: "queue" },
    { messages: { MessageId: "messageId" } },
  );

  it("accepts the old name, also in strict objects and array items", () => {
    expect(schema.parse({ name: "orders", messages: [{ MessageId: "m1" }] })).toEqual({
      queue: "orders",
      messages: [{ messageId: "m1" }],
    });
  });

  it("accepts the new name and prefers it when both are sent", () => {
    expect(schema.parse({ queue: "new" })).toEqual({ queue: "new" });
    expect(schema.parse({ queue: "new", name: "old" })).toEqual({ queue: "new" });
  });

  it("still rejects unknown keys", () => {
    expect(schema.safeParse({ queue: "q", other: 1 }).success).toBe(false);
  });

  it("advertises only the new names", () => {
    const json = z.toJSONSchema(schema, { io: "input" });
    expect(Object.keys(json.properties ?? {})).toEqual(["queue", "messages"]);
    expect(JSON.stringify(json)).not.toContain("MessageId");
  });
});

describe("epochMsToIso", () => {
  it("formats epoch milliseconds as ISO 8601", () => {
    expect(epochMsToIso(1_700_000_000_000)).toBe("2023-11-14T22:13:20.000Z");
  });
});
