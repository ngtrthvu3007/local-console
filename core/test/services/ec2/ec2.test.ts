import type { Image } from "@aws-sdk/client-ec2";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_AMI_ARCHITECTURE,
  NAME_MAX_LENGTH,
  USER_DATA_MAX_BYTES,
} from "#services/ec2/constants.ts";
import {
  amiWarning,
  defaultImage,
  instanceTypeError,
  instanceTypesFor,
} from "#services/ec2/images.ts";
import { ACTION_ALLOWED, instanceName } from "#services/ec2/instances.ts";
import { launchInstanceSchema } from "#services/ec2/schemas.ts";
import { base64ToUtf8, utf8ToBase64 } from "#shared/utils/encoding.ts";
import { ec2Routes } from "#services/ec2/paths.ts";

describe("userData", () => {
  it("encodes UTF-8 as base64 that AWS decodes", () => {
    expect(utf8ToBase64("#!/bin/bash\necho hi")).toBe(
      Buffer.from("#!/bin/bash\necho hi").toString("base64"),
    );
  });

  it("round-trips Vietnamese text and emoji", () => {
    const script = "#!/bin/bash\necho 'xin chào, Việt Nam 🚀' > /tmp/hello";
    expect(base64ToUtf8(utf8ToBase64(script))).toBe(script);
  });

  it("decodes what Floci returns", () => {
    expect(base64ToUtf8(Buffer.from("xin chào").toString("base64"))).toBe("xin chào");
  });
});

describe("instanceName", () => {
  it("reads the Name tag, shows a dash without one", () => {
    expect(instanceName({ Tags: [{ Key: "Name", Value: "web-1" }] })).toBe("web-1");
    expect(instanceName({ Tags: [{ Key: "Env", Value: "dev" }] })).toBe("—");
    expect(instanceName({})).toBe("—");
  });
});

describe("launchInstanceSchema", () => {
  const VALID = { name: "web-1", imageId: "ami-1", instanceType: "t3.micro", userData: "" };
  const messages = (form: Partial<typeof VALID>) =>
    launchInstanceSchema.safeParse({ ...VALID, ...form }).error?.issues.map((i) => i.message) ?? [];

  it("accepts a minimal form", () => {
    expect(messages({})).toEqual([]);
    expect(messages({ name: "" })).toEqual([]);
  });

  it("accepts Graviton types", () => {
    expect(messages({ instanceType: "t4g.micro" })).toEqual([]);
  });

  it("requires an AMI", () => {
    expect(messages({ imageId: "" })).toEqual(["Choose an AMI."]);
  });

  it("limits the name to 256 characters", () => {
    expect(messages({ name: "a".repeat(NAME_MAX_LENGTH) })).toEqual([]);
    expect(messages({ name: "a".repeat(NAME_MAX_LENGTH + 1) })).toEqual([
      `Must be at most ${NAME_MAX_LENGTH} characters.`,
    ]);
  });

  it("trims the name before checking its length", () => {
    const name = ` ${"a".repeat(NAME_MAX_LENGTH)} `;
    expect(launchInstanceSchema.parse({ ...VALID, name }).name).toBe("a".repeat(NAME_MAX_LENGTH));
  });

  it("accepts only the listed instance types", () => {
    expect(messages({ instanceType: "t3.medium" })).toEqual([]);
    const issues = launchInstanceSchema.safeParse({ ...VALID, instanceType: "m5.large" }).error
      ?.issues;
    expect(issues?.map((issue) => issue.path)).toEqual([["instanceType"]]);
  });

  it("limits user data to 16 KB counted in bytes, not characters", () => {
    expect(messages({ userData: "a".repeat(USER_DATA_MAX_BYTES) })).toEqual([]);
    expect(messages({ userData: "a".repeat(USER_DATA_MAX_BYTES + 1) })).toEqual([
      `Must be at most ${USER_DATA_MAX_BYTES} bytes.`,
    ]);
    // A 2-byte character: within the character count but over the byte limit
    expect(messages({ userData: "à".repeat(USER_DATA_MAX_BYTES / 2 + 1) })).toHaveLength(1);
  });
});

describe("amiWarning", () => {
  it("warns about images Floci can't run as named", () => {
    expect(amiWarning({ Architecture: "arm64", Name: "al2023" })).toMatch(/arm64/);
    expect(amiWarning({ Architecture: "x86_64", Name: "Windows_Server-2022" })).toMatch(/Windows/);
    expect(amiWarning({ Architecture: "x86_64", Name: "alpine-linux-latest" })).toMatch(/Alpine/);
  });

  it("reads the description too", () => {
    expect(amiWarning({ Name: "base", Description: "Microsoft WINDOWS Server" })).toMatch(
      /Windows/,
    );
  });

  it("stays quiet for images that work", () => {
    expect(amiWarning({ Architecture: "x86_64", Name: "al2023-ami" })).toBeUndefined();
    expect(amiWarning({ Architecture: "x86_64", Name: "ubuntu-jammy-22.04" })).toBeUndefined();
    expect(amiWarning(undefined)).toBeUndefined();
  });
});

describe("defaultImage", () => {
  const al2023: Image = {
    ImageId: "ami-x86",
    Description: "Amazon Linux 2023 AMI",
    Architecture: DEFAULT_AMI_ARCHITECTURE,
  };
  const arm: Image = { ...al2023, ImageId: "ami-arm", Architecture: "arm64" };

  it("picks the x86_64 Amazon Linux 2023 image", () => {
    expect(defaultImage([arm, al2023])).toBe(al2023);
  });

  it("is undefined without one", () => {
    expect(defaultImage([arm])).toBeUndefined();
  });
});

describe("instance types by architecture", () => {
  const x86: Image = { ImageId: "ami-x86", Architecture: DEFAULT_AMI_ARCHITECTURE };
  const arm: Image = { ImageId: "ami-arm", Architecture: "arm64" };

  it("offers Graviton types for arm64 and t3 for the rest", () => {
    expect(instanceTypesFor(arm)).toEqual(["t4g.micro", "t4g.small", "t4g.medium"]);
    expect(instanceTypesFor(x86)).toEqual(["t3.micro", "t3.small", "t3.medium"]);
    expect(instanceTypesFor(undefined)).toEqual(["t3.micro", "t3.small", "t3.medium"]);
  });

  it("names the types that fit when the architecture differs", () => {
    expect(instanceTypeError(arm, "t4g.small")).toBeUndefined();
    expect(instanceTypeError(arm, "t3.micro")).toBe(
      "Instance type t3.micro doesn't run the arm64 image ami-arm. Use t4g.micro, t4g.small, t4g.medium.",
    );
    expect(instanceTypeError(x86, "t4g.micro")).toContain("Use t3.micro, t3.small, t3.medium.");
  });
});

describe("ACTION_ALLOWED", () => {
  it("matches the states AWS allows", () => {
    expect(ACTION_ALLOWED.stop("running")).toBe(true);
    expect(ACTION_ALLOWED.stop("stopped")).toBe(false);
    expect(ACTION_ALLOWED.start("stopped")).toBe(true);
    expect(ACTION_ALLOWED.start("running")).toBe(false);
    expect(ACTION_ALLOWED.reboot("running")).toBe(true);
    expect(ACTION_ALLOWED.terminate("stopped")).toBe(true);
    expect(ACTION_ALLOWED.terminate("terminated")).toBe(false);
  });
});

describe("ec2Routes", () => {
  it("builds the instance link", () => {
    expect(ec2Routes.instance("i-1")).toBe("/ec2/instances/i-1");
  });
});
