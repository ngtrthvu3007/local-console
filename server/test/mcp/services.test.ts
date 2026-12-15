import { describe, expect, it, vi } from "vitest";
import { createApiGatewayService } from "@localconsole/core/apigateway";
import { createS3Service } from "@localconsole/core/s3";
import { createTerraformService } from "@localconsole/core/terraform";
import { loadConfig } from "../../src/config.ts";
import { createServices } from "../../src/mcp/services.ts";

vi.mock("@localconsole/core/apigateway", async (importOriginal) => {
  const original = await importOriginal<typeof import("@localconsole/core/apigateway")>();
  return { ...original, createApiGatewayService: vi.fn(original.createApiGatewayService) };
});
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

  it("builds the API Gateway service once and shares it with the Lambda triggers", () => {
    vi.mocked(createApiGatewayService).mockClear();
    const config = loadConfig({});
    const services = createServices(config);

    expect(createApiGatewayService).toHaveBeenCalledTimes(1);
    expect(services.flociUrl).toBe(config.AWS_ENDPOINT_URL);
  });
});
