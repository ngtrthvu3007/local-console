import { z } from "zod";
import { describe, expect, it, vi } from "vitest";
import { USER_DATA_MAX_BYTES } from "@localconsole/core/ec2";
import { APP_DATA_WARNING, DEFAULT_GROUPS } from "../../src/mcp/constants.ts";
import { selectTools } from "../../src/mcp/registry.ts";
import { EC2_TOOLS, NO_DEFAULT_IMAGE } from "../../src/mcp/tools/ec2.ts";
import { CREATES, DESTROYS, READ_ONLY, UPDATES } from "../../src/mcp/tool.ts";
import { toolKit } from "./toolKit.ts";

const { tool, namesWith, messagesOf, run } = toolKit(EC2_TOOLS);

const AL2023 = {
  ImageId: "ami-al2023",
  Description: "Amazon Linux 2023 AMI",
  Architecture: "x86_64",
};
const ARM = { ImageId: "ami-arm", Description: "Other", Architecture: "arm64" };
const instance = (id: string, state: string) => ({ InstanceId: id, State: { Name: state } });

describe("EC2 tools", () => {
  it("has the 7 tools of the spec", () => {
    expect(EC2_TOOLS.tools.map((item) => item.name)).toEqual([
      "ec2_read_instance",
      "ec2_read_image",
      "ec2_launch_instance",
      "ec2_start_instance",
      "ec2_stop_instance",
      "ec2_reboot_instance",
      "ec2_terminate_instance",
    ]);
  });

  it("is not a default group", () => {
    expect(DEFAULT_GROUPS).not.toContain(EC2_TOOLS.id);
  });

  it("marks the annotations", () => {
    expect(EC2_TOOLS.tools.map((t) => t.annotations)).toEqual([
      READ_ONLY,
      READ_ONLY,
      CREATES,
      UPDATES,
      UPDATES,
      CREATES,
      DESTROYS,
    ]);
    expect(namesWith("readOnlyHint")).toEqual(["ec2_read_instance", "ec2_read_image"]);
    expect(namesWith("destructiveHint")).toEqual(["ec2_terminate_instance"]);
    expect(tool("ec2_launch_instance").annotations).toMatchObject({ destructiveHint: false });
    expect(tool("ec2_stop_instance").annotations).toMatchObject({ idempotentHint: true });
  });

  it("keeps 2 tools with read_only", () => {
    const names = selectTools({ services: ["ec2"], readOnly: true }).map((item) => item.name);
    expect(names).toEqual(["ec2_read_instance", "ec2_read_image"]);
  });

  it("mentions the stop duration and the reboot caveat", () => {
    expect(tool("ec2_stop_instance").description).toContain("30 seconds");
    expect(tool("ec2_reboot_instance").description).toContain("still reports running");
    expect(tool("ec2_reboot_instance").description).toContain("stop it and then start it");
  });

  it("warns that userData is app data", () => {
    expect(tool("ec2_read_instance").description).toContain(APP_DATA_WARNING);
  });

  it("needs an instance for get", () => {
    expect(messagesOf("ec2_read_instance", { method: "get" })).toEqual([
      'Enter instance for method "get".',
    ]);
  });

  it("fails get of an unknown id before getUserData", async () => {
    const getUserData = vi.fn();
    const result = await run(
      "ec2_read_instance",
      { method: "get", instance: "i-x" },
      { ec2: { getInstance: async () => null, getUserData } },
    );
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe("Instance i-x not found.");
    expect(getUserData).not.toHaveBeenCalled();
  });

  it("maps an instance to its summary", async () => {
    const result = await run(
      "ec2_read_instance",
      { method: "get", instance: "i-1" },
      {
        ec2: {
          getInstance: async () => ({
            ...instance("i-1", "running"),
            Tags: [{ Key: "Name", Value: "web" }],
            InstanceType: "t3.micro",
            ImageId: "ami-1",
            LaunchTime: new Date("2026-12-11T10:00:00.000Z"),
            PrivateIpAddress: "10.0.0.5",
            SecurityGroups: [{ GroupId: "sg-1", GroupName: "default" }],
          }),
          getUserData: async () => "echo hi",
        },
      },
    );
    expect(result.structuredContent).toEqual({
      consoleUrl: "/ec2/instances/i-1",
      instance: "i-1",
      name: "web",
      state: "running",
      instanceType: "t3.micro",
      image: "ami-1",
      launchedAt: "2026-12-11T10:00:00.000Z",
      privateIp: "10.0.0.5",
      securityGroups: ["sg-1"],
      userData: "echo hi",
    });
  });

  it("drops empty fields on get", async () => {
    const result = await run(
      "ec2_read_instance",
      { method: "get", instance: "i-1" },
      { ec2: { getInstance: async () => instance("i-1", "running"), getUserData: async () => "" } },
    );
    expect(result.structuredContent).toEqual({
      consoleUrl: "/ec2/instances/i-1",
      instance: "i-1",
      state: "running",
    });
  });

  it("lists by state", async () => {
    const ec2 = {
      listInstances: async () => [instance("i-1", "running"), instance("i-2", "stopped")],
    };
    const stopped = await run("ec2_read_instance", { method: "list", state: "stopped" }, { ec2 });
    expect(stopped.structuredContent!.items).toMatchObject([{ instance: "i-2", state: "stopped" }]);
    const all = await run("ec2_read_instance", { method: "list" }, { ec2 });
    expect(all.structuredContent!.items).toHaveLength(2);
    expect(messagesOf("ec2_read_instance", { method: "list", state: "bogus" })).toBeDefined();
  });

  it("lists images with their warning", async () => {
    const result = await run(
      "ec2_read_image",
      {},
      { ec2: { listImages: async () => [AL2023, ARM] } },
    );
    const [first, second] = result.structuredContent!.items;
    expect(first).toEqual({
      image: "ami-al2023",
      description: "Amazon Linux 2023 AMI",
      architecture: "x86_64",
    });
    expect(second.warning).toContain("arm64");
  });

  describe("launch", () => {
    const launch = (input: object, ec2: object) => run("ec2_launch_instance", input, { ec2 });

    it("uses the default image without image", async () => {
      const launchInstance = vi.fn(async () => "i-new");
      const result = await launch({}, { listImages: async () => [ARM, AL2023], launchInstance });
      expect(launchInstance).toHaveBeenCalledWith(
        expect.objectContaining({ imageId: "ami-al2023", instanceType: "t3.micro" }),
      );
      expect(result.structuredContent).toMatchObject({ instance: "i-new" });
    });

    it("fails without a default image", async () => {
      const launchInstance = vi.fn();
      const result = await launch({}, { listImages: async () => [ARM], launchInstance });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toBe(NO_DEFAULT_IMAGE);
      expect(launchInstance).not.toHaveBeenCalled();
    });

    it("refuses an image Floci would silently replace", async () => {
      const launchInstance = vi.fn();
      const result = await launch(
        { image: "ami-nope" },
        { listImages: async () => [ARM, AL2023], launchInstance },
      );
      expect(result.content[0].text).toContain("Image ami-nope isn't in Floci's catalog");
      expect(launchInstance).not.toHaveBeenCalled();
    });

    it("warns when the chosen image is arm64", async () => {
      const launchInstance = vi.fn(async () => "i-new");
      const result = await launch(
        { image: "ami-arm" },
        { listImages: async () => [ARM, AL2023], launchInstance },
      );
      expect(result.structuredContent!.warning).toContain("arm64");
      expect(launchInstance).toHaveBeenCalledWith(
        expect.objectContaining({ imageId: "ami-arm", instanceType: "t4g.micro" }),
      );
    });

    it("refuses an instance type of another architecture than the image", async () => {
      const launchInstance = vi.fn();
      const result = await launch(
        { image: "ami-arm", instanceType: "t3.micro" },
        { listImages: async () => [ARM, AL2023], launchInstance },
      );
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toBe(
        "Instance type t3.micro doesn't run the arm64 image ami-arm. Use t4g.micro, t4g.small, t4g.medium.",
      );
      expect(launchInstance).not.toHaveBeenCalled();
    });

    it("advertises userData as plain text and defaults it", () => {
      expect(
        z.toJSONSchema(tool("ec2_launch_instance").inputSchema, { io: "input" }).properties,
      ).toMatchObject({
        userData: { description: "Plain shell script run at first boot, not base64.", default: "" },
      });
    });

    it("defaults userData to empty", () => {
      expect(tool("ec2_launch_instance").inputSchema.parse({})).toMatchObject({ userData: "" });
    });

    it("refuses an unknown key", () => {
      expect(messagesOf("ec2_launch_instance", { imageId: "ami-123" })).toEqual([
        expect.stringContaining("Unrecognized key"),
      ]);
    });

    it("refuses bad input", async () => {
      expect(messagesOf("ec2_launch_instance", { instanceType: "m5.large" })).toBeDefined();
      expect(
        messagesOf("ec2_launch_instance", { userData: "x".repeat(USER_DATA_MAX_BYTES + 1) }),
      ).toEqual([`Must be at most ${USER_DATA_MAX_BYTES} bytes.`]);
    });
  });

  it("reports a wrong state through fail", async () => {
    const result = await run(
      "ec2_start_instance",
      { instance: "i-1" },
      {
        ec2: {
          runInstanceAction: async () => {
            throw new Error("Can't start i-1: the instance is running.");
          },
        },
      },
    );
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe("Can't start i-1: the instance is running.");
  });

  it("runs an action", async () => {
    const runInstanceAction = vi.fn();
    const result = await run(
      "ec2_terminate_instance",
      { instance: "i-1" },
      { ec2: { runInstanceAction } },
    );
    expect(runInstanceAction).toHaveBeenCalledWith({ id: "i-1", action: "terminate" });
    expect(result.structuredContent).toMatchObject({ instance: "i-1" });
  });
});
