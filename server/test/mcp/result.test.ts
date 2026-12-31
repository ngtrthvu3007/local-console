import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  bulkResult,
  fail,
  FLOCI_DOWN_MESSAGE,
  FLOCI_TIMEOUT_MESSAGE,
  ok,
  page,
  resolveEach,
  truncateText,
} from "../../src/mcp/result.ts";

const textOf = (result: ReturnType<typeof fail>) =>
  result.content.map((block) => (block.type === "text" ? block.text : "")).join();

describe("truncateText", () => {
  it("cuts long text and says so", () => {
    const result = truncateText("a".repeat(20_001));
    expect(result.text).toHaveLength(20_000);
    expect(result.truncated).toBe(true);
  });

  it("keeps short text", () => {
    expect(truncateText("hello")).toEqual({ text: "hello", truncated: false });
  });
});

describe("page", () => {
  const items = Array.from({ length: 120 }, (_, index) => index);

  it("returns one page and the offset of the next", () => {
    const first = page(items, 50);
    expect(first.items).toHaveLength(50);
    expect(first.nextToken).toBe("50");
  });

  it("has no nextToken on the last page", () => {
    const last = page(items, 50, "100");
    expect(last.items).toEqual(items.slice(100));
    expect(last).not.toHaveProperty("nextToken");
  });
});

describe("resolveEach", () => {
  it("keeps what it finds and lists the rest as failures", async () => {
    const resolve = async (name: string) => {
      if (name === "nope") throw new Error("Queue nope not found.");
      return { name };
    };

    expect(await resolveEach(["nope", "orders"], resolve)).toEqual({
      found: [{ name: "orders" }],
      failures: ["nope: Queue nope not found."],
    });
  });
});

describe("ok", () => {
  it("returns structured content with the console URL and the same JSON as text", () => {
    const result = ok({ a: 1, at: new Date(0) }, "http://localhost:3701/sqs/queues/q");
    expect(result.structuredContent).toEqual({
      a: 1,
      at: "1970-01-01T00:00:00.000Z",
      consoleUrl: "http://localhost:3701/sqs/queues/q",
    });
    expect(JSON.parse(textOf(result))).toEqual(result.structuredContent);
  });
});

describe("fail", () => {
  it("lists validation errors like the SDK does for tool input", () => {
    const error = new z.ZodError([
      { code: "custom", path: ["queue"], message: "Enter a queue name.", input: "" },
      { code: "custom", path: ["tags", 0, "key"], message: "Enter a key.", input: "" },
      { code: "custom", path: [], message: "Send id or all.", input: {} },
    ]);

    expect(textOf(fail(error))).toBe(
      "queue: Enter a queue name., tags.0.key: Enter a key., Send id or all.",
    );
  });

  it("says Floci is busy when the request times out", () => {
    const result = fail(new DOMException("x", "TimeoutError"));
    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(FLOCI_TIMEOUT_MESSAGE);
  });

  it("tells how to start Floci when the SDK can't connect", () => {
    const result = fail(Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" }));
    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(FLOCI_DOWN_MESSAGE);
    expect(textOf(result)).toContain("docker compose up -d floci");
  });

  it("finds the connection error inside fetch's cause (AggregateError for localhost)", () => {
    const cause = Object.assign(new AggregateError([{ code: "ECONNREFUSED" }]), { code: "" });
    expect(textOf(fail(new TypeError("fetch failed", { cause })))).toBe(FLOCI_DOWN_MESSAGE);
  });

  it("shows an AWS error like the console flashbar", () => {
    const error = Object.assign(new Error("The specified queue does not exist."), {
      name: "QueueDoesNotExist",
    });
    expect(textOf(fail(error))).toBe("QueueDoesNotExist: The specified queue does not exist.");
  });

  it("says how to turn on the stream a trigger needs", () => {
    expect(textOf(fail(new Error("orders: Stream is off.")))).toBe(
      "orders: Stream is off. Turn it on with dynamodb_update_table.",
    );
  });

  it("shows the form message of a zod error", () => {
    const error = z.object({ name: z.string().min(1, "Enter a queue name.") }).safeParse({
      name: "",
    }).error;
    expect(textOf(fail(error))).toContain("Enter a queue name.");
  });
});

describe("bulkResult", () => {
  it("returns the count when nothing failed", () => {
    const result = bulkResult({ count: 2, failures: [] }, "http://console/");
    expect(result.isError).toBeUndefined();
    expect(result.structuredContent).toEqual({ count: 2, consoleUrl: "http://console/" });
  });

  it("marks a partial failure as an error and keeps the count and failures", () => {
    const result = bulkResult(
      { count: 1, failures: ["a: denied", "b: missing"] },
      "http://console/",
    );
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toEqual({
      count: 1,
      failures: ["a: denied", "b: missing"],
      note: "The others are done.",
      consoleUrl: "http://console/",
    });
    const none = bulkResult({ count: 0, failures: ["a: denied"] }, "http://console/");
    expect(none.structuredContent).not.toHaveProperty("note");
    expect(JSON.parse(textOf(result)).failures).toHaveLength(2);
  });
});
