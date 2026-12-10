import { describe, expect, it } from "vitest";
import { z } from "zod";
import { SMS_NUMBER_NOTE } from "@localconsole/core/sns";
import { APP_DATA_WARNING, DEFAULT_GROUPS } from "../../src/mcp/constants.ts";
import { SNS_TOOLS } from "../../src/mcp/tools/sns.ts";

const tool = (name: string) => SNS_TOOLS.tools.find((candidate) => candidate.name === name)!;
const namesWith = (hint: "readOnlyHint" | "destructiveHint") =>
  SNS_TOOLS.tools.filter((candidate) => candidate.annotations[hint]).map((item) => item.name);
const messagesOf = (name: string, input: unknown) =>
  tool(name)
    .inputSchema.safeParse(input)
    .error?.issues.map((issue) => issue.message);
const propertiesOf = (name: string) =>
  (z.toJSONSchema(tool(name).inputSchema, { io: "input" }) as any).properties;

const SUBSCRIPTION_ARN = "arn:aws:sns:us-east-1:000000000000:events:id";

describe("SNS tools", () => {
  it("has the 10 tools of the spec", () => {
    expect(SNS_TOOLS.tools.map((item) => item.name)).toEqual([
      "sns_read_topic",
      "sns_read_sms",
      "sns_create_topic",
      "sns_delete_topic",
      "sns_publish_message",
      "sns_create_subscription",
      "sns_update_subscription",
      "sns_delete_subscription",
      "sns_publish_sms",
      "sns_delete_sms",
    ]);
  });

  it("is not a default group", () => {
    expect(DEFAULT_GROUPS).not.toContain(SNS_TOOLS.id);
  });

  it("marks read, update and destructive tools", () => {
    expect(namesWith("readOnlyHint")).toEqual(["sns_read_topic", "sns_read_sms"]);
    expect(namesWith("destructiveHint")).toEqual([
      "sns_delete_topic",
      "sns_delete_subscription",
      "sns_delete_sms",
    ]);
    expect(tool("sns_update_subscription").annotations.idempotentHint).toBe(true);
  });

  it("needs a topic unless the method is list", () => {
    expect(messagesOf("sns_read_topic", { method: "get" })).toEqual([
      'Enter topic for method "get".',
    ]);
    expect(messagesOf("sns_read_topic", { method: "list" })).toBeUndefined();
  });

  it("checks create topic with the form schema and fills the form defaults", () => {
    expect(messagesOf("sns_create_topic", { name: "events.fifo" })).toEqual([
      expect.stringMatching(/Only FIFO/),
    ]);
    expect(tool("sns_create_topic").inputSchema.parse({ name: "events" })).toEqual({
      name: "events",
      type: "standard",
      contentBasedDedup: false,
      encrypted: false,
      kmsKeyId: "",
    });
  });

  it("takes a number as a message attribute value", () => {
    const parsed = tool("sns_publish_message").inputSchema.parse({
      topic: "events",
      body: "hi",
      attributes: [{ name: "count", type: "Number", value: 5 }],
    }) as { attributes: { value: string }[] };
    expect(parsed.attributes[0].value).toBe("5");
  });

  it("explains the SMS tools", () => {
    expect(tool("sns_publish_sms").description).toContain(SMS_NUMBER_NOTE);
    expect(tool("sns_publish_sms").description).not.toContain("Any number works");
    expect(tool("sns_read_sms").description).toContain(APP_DATA_WARNING);
    expect(tool("sns_delete_sms").description).toContain("every region");
    expect(tool("sns_delete_topic").description).toContain("its subscriptions");
  });

  it("describes the subscription fields", () => {
    const properties = propertiesOf("sns_create_subscription");
    expect(properties.filterPolicy.description).toContain('{"type":["order"]}');
    expect(properties.url.description).toContain("host.docker.internal");
    expect(properties.queueArn.description).toBeTruthy();
  });

  it("needs a field to update and a JSON object as filter policy", () => {
    expect(messagesOf("sns_update_subscription", { subscriptionArn: SUBSCRIPTION_ARN })).toEqual([
      "Set at least one of filterPolicy, filterScope or rawDelivery.",
    ]);
    expect(
      messagesOf("sns_update_subscription", {
        subscriptionArn: SUBSCRIPTION_ARN,
        filterPolicy: "{bad",
      }),
    ).toHaveLength(1);
    expect(
      messagesOf("sns_update_subscription", {
        subscriptionArn: SUBSCRIPTION_ARN,
        rawDelivery: true,
      }),
    ).toBeUndefined();
  });
});
