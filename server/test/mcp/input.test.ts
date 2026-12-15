import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  awsPageShape,
  epochMsToIso,
  jsonOfToken,
  NEXT_TOKEN_MESSAGE,
  pageShape,
  required,
  tokenOf,
  toArn,
  withAliases,
} from "../../src/mcp/input.ts";

const KEY_JSON = '{"pk":{"S":"a/b+c"}}';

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

describe("awsPageShape tokens", () => {
  it("round-trips JSON through a base64url token", () => {
    const token = tokenOf(KEY_JSON);

    expect(token).not.toMatch(/[+/=]/);
    expect(jsonOfToken(token)).toBe(KEY_JSON);
  });

  it.each(['{"pk":{"S":"order>100"}}', '{"pk":{"S":"???"}}'])(
    "round-trips a token containing - or _: %s",
    (json) => {
      const token = tokenOf(json);

      expect(token).toMatch(/[-_]/);
      expect(jsonOfToken(token)).toBe(json);
    },
  );

  it("rejects a bad token or non-JSON", () => {
    expect(() => jsonOfToken("%%%")).toThrow(NEXT_TOKEN_MESSAGE);
    expect(() => jsonOfToken("e30%")).toThrow(NEXT_TOKEN_MESSAGE);
    expect(() => jsonOfToken(tokenOf("not json"))).toThrow(NEXT_TOKEN_MESSAGE);
  });

  it("accepts a non-numeric nextToken", () => {
    expect(awsPageShape.nextToken.parse("abc_-")).toBe("abc_-");
  });
});

describe("toArn", () => {
  const BUS_ARN = "arn:aws:events:us-east-1:000000000000:event-bus/orders";
  const calls: string[] = [];
  const services = {
    eventbridge: {
      listBuses: async () => {
        calls.push("listBuses");
        return [{ name: "orders", arn: BUS_ARN }];
      },
    },
    stepfunctions: { getStateMachine: async (name: string) => ({ arn: `arn:sfn:${name}` }) },
    ecs: {
      getCluster: async (name: string) => (name === "dev" ? { clusterArn: "arn:ecs:dev" } : null),
    },
  } as unknown as Parameters<typeof toArn>[0];

  it("turns a bus, state machine or cluster name into its ARN", async () => {
    expect(await toArn(services, "eventbus", "orders")).toBe(BUS_ARN);
    expect(await toArn(services, "stepfunctions", "flow")).toBe("arn:sfn:flow");
    expect(await toArn(services, "ecs", "dev")).toBe("arn:ecs:dev");
  });

  it("passes an ARN through without asking a facade", async () => {
    calls.length = 0;

    expect(await toArn(services, "eventbus", BUS_ARN)).toBe(BUS_ARN);
    expect(calls).toEqual([]);
  });

  it("says when the bus or cluster doesn't exist", async () => {
    await expect(toArn(services, "eventbus", "nope")).rejects.toThrow(
      "Event bus nope doesn't exist.",
    );
    await expect(toArn(services, "ecs", "nope")).rejects.toThrow("Cluster nope not found.");
  });
});
