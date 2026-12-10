import { describe, expect, it } from "vitest";
import { DEFAULT_EVENT_TEMPLATE, eventTemplates } from "#services/lambda/constants.ts";

const REGION = "ap-southeast-1";
const templates = eventTemplates(REGION);

describe("eventTemplates", () => {
  it("lists the templates in order", () => {
    expect(Object.keys(templates)).toEqual([
      "Hello world",
      "S3 Put",
      "SQS message",
      "API Gateway REST (v1)",
      "API Gateway HTTP API (v2)",
      "DynamoDB Stream",
      "SNS",
      "EventBridge (scheduled)",
      "Kinesis",
    ]);
    expect(DEFAULT_EVENT_TEMPLATE).toBe("Hello world");
  });

  it("builds an HTTP API v2 event", () => {
    const event = templates["API Gateway HTTP API (v2)"];
    expect(event.version).toBe("2.0");
    expect(event.routeKey).toBeTruthy();
    expect(event.requestContext.http.method).toBeTruthy();
  });

  it("builds a DynamoDB stream event in the region", () => {
    const [record] = templates["DynamoDB Stream"].Records;
    expect(record.eventName).toBe("INSERT");
    expect(record.eventSource).toBe("aws:dynamodb");
    expect(record.awsRegion).toBe(REGION);
    expect(record.dynamodb.NewImage).toBeDefined();
  });

  it("builds an SNS event", () => {
    const [record] = templates.SNS.Records;
    expect(record.EventSource).toBe("aws:sns");
    expect(typeof record.Sns.Message).toBe("string");
  });

  it("builds a scheduled EventBridge event in the region", () => {
    const event = templates["EventBridge (scheduled)"];
    expect(event["detail-type"]).toBe("Scheduled Event");
    expect(event.source).toBe("aws.events");
    expect(event.region).toBe(REGION);
  });

  it("builds a Kinesis event with base64 JSON data", () => {
    const [record] = templates.Kinesis.Records;
    expect(record.eventSource).toBe("aws:kinesis");
    expect(JSON.parse(Buffer.from(record.kinesis.data, "base64").toString())).toBeTypeOf("object");
  });
});
