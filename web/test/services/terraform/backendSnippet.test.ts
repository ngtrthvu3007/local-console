import { describe, expect, it } from "vitest";
import { backendSnippet } from "../../../src/services/terraform/backendSnippet.ts";

const snippet = backendSnippet("eu-west-1", "http://localhost:4566");

describe("backendSnippet", () => {
  it("matches the backend block of the Terraform guide, with the region filled in", () => {
    expect(snippet).toContain('backend "s3" {');
    expect(snippet).toContain('bucket         = "terraform-state"');
    expect(snippet).toContain('key            = "app/terraform.tfstate"');
    expect(snippet).toContain('region         = "eu-west-1"');
    expect(snippet).toContain("use_lockfile   = true");
    expect(snippet).toContain("use_path_style = true");
  });
  it("runs init against the endpoint with the test credentials", () => {
    expect(snippet).toContain("AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test");
    expect(snippet).toContain("AWS_ENDPOINT_URL=http://localhost:4566 terraform init");
  });
});
