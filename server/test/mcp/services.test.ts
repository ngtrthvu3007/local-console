import { describe, expect, it, vi } from "vitest";
import { createS3Service } from "@localconsole/core/s3";
import { createTerraformService } from "@localconsole/core/terraform";
import { loadConfig } from "../../src/config.ts";
import { createServices } from "../../src/mcp/services.ts";

vi.mock("@localconsole/core/s3", async (importOriginal) => {
  const original = await importOriginal<typeof import("@localconsole/core/s3")>();
  return { ...original, createS3Service: vi.fn(original.createS3Service) };
});
vi.mock("@localconsole/core/terraform", async (importOriginal) => {
  const original = await importOriginal<typeof import("@localconsole/core/terraform")>();
  return { ...original, createTerraformService: vi.fn(original.createTerraformService) };
});

describe("createServices", () => {
  it("gives Terraform its own S3 client, so a region redirect cannot move the S3 tools", async () => {
    createServices(loadConfig({}));
    const [s3Client] = vi.mocked(createS3Service).mock.calls[0];
    const [terraformClient] = vi.mocked(createTerraformService).mock.calls[0];
    expect(terraformClient).not.toBe(s3Client);
    expect(await terraformClient.config.endpoint?.()).toEqual(await s3Client.config.endpoint?.());
  });

  it("returns the Floci URL the console calls, for tools that build links from it", () => {
    const config = loadConfig({});
    expect(createServices(config).flociUrl).toBe(config.AWS_ENDPOINT_URL);
  });
});
