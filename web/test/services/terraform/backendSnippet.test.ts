import { describe, expect, it } from "vitest";
import {
  backendBlock,
  providerBlock,
  TERRAFORM_INIT,
  terraformRun,
} from "../../../src/services/terraform/backendSnippet.ts";

describe("backendBlock", () => {
  const block = backendBlock("eu-west-1");

  it("matches the backend block of the Terraform guide, with the region filled in", () => {
    expect(block).toContain('backend "s3" {');
    expect(block).toContain('bucket         = "terraform-state"');
    expect(block).toContain('key            = "app/terraform.tfstate"');
    expect(block).toContain('region         = "eu-west-1"');
    expect(block).toContain("use_lockfile   = true");
    expect(block).toContain("use_path_style = true");
  });

  it("holds HCL only, the command has its own box", () => {
    expect(block).not.toContain("terraform init");
  });
});

describe("providerBlock", () => {
  const block = providerBlock("ap-southeast-1");

  it("fills the provider region", () => {
    expect(block).toContain('provider "aws"');
    expect(block).toMatch(/region\s+= "ap-southeast-1"/);
  });

  it("uses path-style S3 like every other client", () => {
    expect(block).toContain("s3_use_path_style = true");
  });

  it("relies on AWS_ENDPOINT_URL instead of per-service endpoints", () => {
    expect(block).not.toContain("endpoints {");
  });
});

describe("terraformRun", () => {
  it("runs init against the endpoint with the test credentials", () => {
    const command = terraformRun("http://localhost:4566", TERRAFORM_INIT);

    expect(command).toContain("AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test");
    expect(command).toContain("AWS_ENDPOINT_URL=http://localhost:4566 terraform init");
  });
});
