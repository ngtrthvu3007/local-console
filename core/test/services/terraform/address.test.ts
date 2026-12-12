import { describe, expect, it } from "vitest";
import { addressOf } from "#services/terraform/index.ts";

describe("addressOf", () => {
  it("adds a numeric index in brackets", () => {
    expect(addressOf({ mode: "managed", type: "aws_s3_bucket", name: "assets" }, 0)).toBe(
      "aws_s3_bucket.assets[0]",
    );
  });

  it("quotes a string index", () => {
    expect(addressOf({ mode: "managed", type: "aws_ssm_parameter", name: "flags" }, "a")).toBe(
      'aws_ssm_parameter.flags["a"]',
    );
  });

  it("prefixes data sources", () => {
    expect(addressOf({ mode: "data", type: "aws_caller_identity", name: "me" })).toBe(
      "data.aws_caller_identity.me",
    );
  });

  it("prefixes the module", () => {
    expect(
      addressOf({ module: "module.queue", mode: "managed", type: "aws_sqs_queue", name: "this" }),
    ).toBe("module.queue.aws_sqs_queue.this");
  });
});
