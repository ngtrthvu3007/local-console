import { describe, expect, it } from "vitest";
import { terraformSnippet } from "../../../src/pages/home/terraform.ts";

describe("terraformSnippet", () => {
  const snippet = terraformSnippet("ap-southeast-1", "http://localhost.floci.io:4566");

  it("fills the provider region and runs apply against the endpoint", () => {
    expect(snippet).toContain('provider "aws"');
    expect(snippet).toContain('region = "ap-southeast-1"');
    expect(snippet).toContain("AWS_ENDPOINT_URL=http://localhost.floci.io:4566 terraform apply");
  });

  it("uses path-style S3 like every other client", () => {
    expect(snippet).toContain("s3_use_path_style = true");
  });

  it("passes the test credentials, since the provider needs some", () => {
    expect(snippet).toContain("AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test");
  });

  it("relies on AWS_ENDPOINT_URL instead of per-service endpoints", () => {
    expect(snippet).not.toContain("endpoints {");
  });
});
