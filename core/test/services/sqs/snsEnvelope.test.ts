import { describe, expect, it } from "vitest";
import { unwrapSnsEnvelope } from "#services/sqs/snsEnvelope.ts";

const TOPIC_ARN = "arn:aws:sns:ap-southeast-1:000000000000:orders";

describe("unwrapSnsEnvelope", () => {
  it("reads the message, topic and subject of an SNS notification", () => {
    const body = JSON.stringify({
      Type: "Notification",
      MessageId: "m1",
      TopicArn: TOPIC_ARN,
      Subject: "Order",
      Message: '{"id":1}',
      Timestamp: "2026-12-08T00:00:00.000Z",
    });

    expect(unwrapSnsEnvelope(body)).toEqual({
      topicArn: TOPIC_ARN,
      message: '{"id":1}',
      subject: "Order",
    });
  });

  it("leaves out a missing or null subject", () => {
    const body = JSON.stringify({
      Type: "Notification",
      TopicArn: TOPIC_ARN,
      Message: "hi",
      Subject: null,
    });

    expect(unwrapSnsEnvelope(body)).toEqual({ topicArn: TOPIC_ARN, message: "hi" });
  });

  it("ignores a raw delivery body", () => {
    expect(unwrapSnsEnvelope('{"id":1}')).toBeUndefined();
  });

  it("ignores JSON with Message but no Type", () => {
    expect(
      unwrapSnsEnvelope(JSON.stringify({ TopicArn: TOPIC_ARN, Message: "hi" })),
    ).toBeUndefined();
  });

  it("ignores a body that isn't JSON", () => {
    expect(unwrapSnsEnvelope("hello")).toBeUndefined();
  });
});
