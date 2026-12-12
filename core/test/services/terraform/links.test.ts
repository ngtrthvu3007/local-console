import { describe, expect, it } from "vitest";
import { resourceHref } from "#services/cloudformation/resourceLinks.ts";
import { resourceLink } from "#services/terraform/index.ts";

const QUEUE_URL = "http://localhost.floci.io:4566/000000000000/orders";

describe("resourceLink", () => {
  it("reuses the CloudFormation link of the same service", () => {
    expect(resourceLink("aws_s3_bucket", "assets")).toBe(resourceHref("AWS::S3::Bucket", "assets"));
    expect(resourceLink("aws_sqs_queue", QUEUE_URL)).toBe(
      resourceHref("AWS::SQS::Queue", QUEUE_URL),
    );
    expect(resourceLink("aws_lambda_function", "fn")).toBe(
      resourceHref("AWS::Lambda::Function", "fn"),
    );
  });

  it("has no link for a type without a page", () => {
    expect(resourceLink("aws_lambda_permission", "x")).toBeUndefined();
  });
});
