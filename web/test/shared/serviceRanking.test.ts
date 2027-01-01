import { describe, expect, it } from "vitest";
import { services } from "../../src/registry.ts";
import { BEDROCK_SERVICE_ID } from "../../src/shared/constants.ts";
import { matchPages, rankServices } from "../../src/shared/serviceRanking.ts";

const link = (text: string) => ({ text, href: `/${text}` });
const item = (id: string, name: string, fullName: string, navigation = [link(name)]) => ({
  id,
  name,
  fullName,
  description: "Managed thing",
  navigation,
});

const fixture = [
  item("s3", "S3", "Amazon S3"),
  item("sns", "SNS", "Amazon SNS"),
  item("sqs", "SQS", "Amazon SQS"),
  item("lambda", "Lambda", "AWS Lambda"),
  item("logs", "CloudWatch Logs", "Amazon CloudWatch Logs"),
  item("ses", "SES", "Amazon SES", [link("Identities"), link("Templates")]),
];
const ids = (list: { id: string }[]) => list.map((entry) => entry.id);

describe("rankServices", () => {
  it("puts S3 first for s", () => {
    expect(ids(rankServices(fixture, "s", []))[0]).toBe("s3");
  });

  it("does not match the AWS prefix", () => {
    expect(rankServices(fixture, "aws", [])).toEqual([]);
  });

  it("puts a service first for its full name, before one that only describes it", () => {
    expect(ids(rankServices(services, "Amazon Bedrock", []))[0]).toBe(BEDROCK_SERVICE_ID);
  });

  it("puts pinned first within a rank", () => {
    const result = ids(rankServices(fixture, "s", ["sqs"]));
    expect(result.indexOf("sqs")).toBeLessThan(result.indexOf("sns"));
  });

  it("ranks a name prefix before a word prefix", () => {
    expect(ids(rankServices(fixture, "l", []))).toEqual(["lambda", "logs"]);
  });
});

describe("matchPages", () => {
  it("finds SES Templates for temp", () => {
    expect(matchPages(fixture, "temp").map(({ link }) => link.text)).toEqual(["Templates"]);
  });
});
