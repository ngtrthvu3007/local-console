import { describe, expect, it } from "vitest";
import { FLOCI_TOOLS } from "../../src/mcp/tools/floci.ts";
import { toolKit } from "./toolKit.ts";

describe("floci_read_status", () => {
  it("gives the region the tools work in, not Floci's own default", async () => {
    const floci = {
      getInfo: async () => ({
        version: "2.6.0",
        defaults: { region: "us-east-1" },
        services: { sqs: "running", s3: "available" },
      }),
    };
    const { structuredContent } = await toolKit(FLOCI_TOOLS).run(
      "floci_read_status",
      {},
      { region: "ap-southeast-1", floci },
    );

    expect(structuredContent).toMatchObject({ version: "2.6.0", region: "ap-southeast-1" });
    expect(structuredContent).not.toHaveProperty("defaults");
  });
});
