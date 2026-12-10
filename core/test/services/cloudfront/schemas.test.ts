import { describe, expect, it } from "vitest";
import {
  DEFAULT_BEHAVIOR_PATH,
  ORIGIN_PROTOCOLS,
  ORIGIN_TYPES,
  PORT_RANGE,
} from "#services/cloudfront/constants.ts";
import {
  behaviorSchema,
  createDistributionSchema,
  invalidationSchema,
  originSchema,
  settingsSchema,
} from "#services/cloudfront/schemas.ts";

const DESCRIPTION_MAX = 128;
const ROOT_PREFIX_ERROR = "Don't start with /.";
const SPA_ROOT_ERROR = "Set a default root object first.";
const PORT_ERROR = `Enter a port from ${PORT_RANGE.min} to ${PORT_RANGE.max}.`;
const HOST_ERROR = "Enter a host name only, like api.example.com.";
const PATH_ERROR = "Start with / and don't end with /, or leave empty.";

const issues = (result: { error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
  result.error?.issues.map(({ path, message }) => ({ path: path.join("."), message })) ?? [];

const settings = { description: "web", defaultRootObject: "index.html", spa: false };

const customForm = {
  type: ORIGIN_TYPES.custom,
  bucket: "",
  domain: "api.example.com",
  protocol: ORIGIN_PROTOCOLS.https,
  port: "443",
  path: "",
  id: "api",
};
const s3Form = { ...customForm, type: ORIGIN_TYPES.s3, bucket: "site", domain: "", port: "" };

describe("settingsSchema", () => {
  it("trims description and root object", () => {
    expect(
      settingsSchema.parse({
        description: "  web  ",
        defaultRootObject: " index.html ",
        spa: true,
      }),
    ).toEqual({ description: "web", defaultRootObject: "index.html", spa: true });
  });

  it("allows a description up to the limit after trimming", () => {
    const description = ` ${"a".repeat(DESCRIPTION_MAX)} `;
    expect(settingsSchema.safeParse({ ...settings, description }).success).toBe(true);
    expect(
      issues(
        settingsSchema.safeParse({ ...settings, description: "a".repeat(DESCRIPTION_MAX + 1) }),
      ),
    ).toEqual([{ path: "description", message: `Use at most ${DESCRIPTION_MAX} characters.` }]);
  });

  it("rejects a root object starting with /", () => {
    expect(
      issues(settingsSchema.safeParse({ ...settings, defaultRootObject: "/index.html" })),
    ).toEqual([{ path: "defaultRootObject", message: ROOT_PREFIX_ERROR }]);
  });

  it("needs a root object only for SPA", () => {
    expect(settingsSchema.safeParse({ ...settings, defaultRootObject: "" }).success).toBe(true);
    expect(settingsSchema.safeParse({ ...settings, spa: true }).success).toBe(true);
    expect(
      issues(settingsSchema.safeParse({ ...settings, defaultRootObject: "  ", spa: true })),
    ).toEqual([{ path: "spa", message: SPA_ROOT_ERROR }]);
  });
});

describe("createDistributionSchema", () => {
  const form = { ...settings, bucket: "site" };

  it("accepts a bucket with valid settings", () => {
    expect(createDistributionSchema.parse(form)).toEqual(form);
  });

  it("needs a bucket", () => {
    expect(issues(createDistributionSchema.safeParse({ ...form, bucket: "" }))).toEqual([
      { path: "bucket", message: "Choose a bucket." },
    ]);
  });

  it("applies the settings rules", () => {
    expect(
      issues(createDistributionSchema.safeParse({ ...form, defaultRootObject: "/a" })),
    ).toEqual([{ path: "defaultRootObject", message: ROOT_PREFIX_ERROR }]);
    expect(
      issues(createDistributionSchema.safeParse({ ...form, defaultRootObject: "", spa: true })),
    ).toEqual([{ path: "spa", message: SPA_ROOT_ERROR }]);
  });
});

describe("originSchema", () => {
  it("accepts an origin path that is empty or starts but doesn't end with /", () => {
    expect(originSchema([]).safeParse(customForm).success).toBe(true);
    expect(originSchema([]).parse({ ...customForm, path: " /v1 " }).path).toBe("/v1");
  });

  it.each(["v1", "/v1/", "/"])("rejects the origin path %j", (path) => {
    expect(issues(originSchema([]).safeParse({ ...customForm, path }))).toEqual([
      { path: "path", message: PATH_ERROR },
    ]);
  });

  it("needs an origin ID no other origin has, compared after trimming", () => {
    expect(issues(originSchema([]).safeParse({ ...customForm, id: "  " }))).toEqual([
      { path: "id", message: "Enter an origin ID." },
    ]);
    expect(issues(originSchema(["api"]).safeParse({ ...customForm, id: " api " }))).toEqual([
      { path: "id", message: "Another origin has this ID." },
    ]);
    expect(originSchema(["site"]).safeParse(customForm).success).toBe(true);
  });

  it("rejects unknown type and protocol", () => {
    expect(originSchema([]).safeParse({ ...customForm, type: "http" }).success).toBe(false);
    expect(originSchema([]).safeParse({ ...customForm, protocol: "match-viewer" }).success).toBe(
      false,
    );
  });

  it("checks only the bucket for an S3 origin", () => {
    expect(originSchema([]).safeParse({ ...s3Form, domain: "http://x" }).success).toBe(true);
    expect(issues(originSchema([]).safeParse({ ...s3Form, bucket: "" }))).toEqual([
      { path: "bucket", message: "Choose a bucket." },
    ]);
  });

  it.each([
    "http://api.example.com",
    "api.example.com:443",
    "api example.com",
    "api.example.com/v1",
    "",
  ])("rejects the custom origin domain %j", (domain) => {
    expect(issues(originSchema([]).safeParse({ ...customForm, domain }))).toEqual([
      { path: "domain", message: HOST_ERROR },
    ]);
  });

  it("trims the domain and accepts ports at both ends of the range", () => {
    expect(originSchema([]).parse({ ...customForm, domain: " api.example.com " }).domain).toBe(
      "api.example.com",
    );
    expect(
      originSchema([]).safeParse({ ...customForm, port: String(PORT_RANGE.min) }).success,
    ).toBe(true);
    expect(originSchema([]).safeParse({ ...customForm, port: ` ${PORT_RANGE.max} ` }).success).toBe(
      true,
    );
  });

  it.each(["", "0", String(PORT_RANGE.max + 1), "80.5", "abc"])("rejects the port %j", (port) => {
    expect(issues(originSchema([]).safeParse({ ...customForm, port }))).toEqual([
      { path: "port", message: PORT_ERROR },
    ]);
  });

  it("reports domain and port together", () => {
    expect(issues(originSchema([]).safeParse({ ...customForm, domain: "", port: "" }))).toEqual([
      { path: "domain", message: HOST_ERROR },
      { path: "port", message: PORT_ERROR },
    ]);
  });
});

describe("behaviorSchema", () => {
  it("accepts a new path pattern and trims it", () => {
    expect(behaviorSchema(["/api/*"]).parse({ path: " /img/* ", originId: "o" })).toEqual({
      path: "/img/*",
      originId: "o",
    });
  });

  it("needs a path pattern", () => {
    expect(issues(behaviorSchema([]).safeParse({ path: "  ", originId: "o" }))).toEqual([
      { path: "path", message: "Enter a path pattern." },
    ]);
  });

  it("rejects the default path", () => {
    expect(
      issues(behaviorSchema([]).safeParse({ path: DEFAULT_BEHAVIOR_PATH, originId: "o" })),
    ).toEqual([
      { path: "path", message: `The default behavior already matches ${DEFAULT_BEHAVIOR_PATH}.` },
    ]);
  });

  it.each([
    [["/api/*"], "/api/*"],
    [["/api/*"], "api/*"],
    [["api/*"], "/api/*"],
    [["api/*"], "api/*"],
  ])("treats %j and %j as the same path", (existing, path) => {
    expect(issues(behaviorSchema(existing).safeParse({ path, originId: "o" }))).toEqual([
      { path: "path", message: "Another behavior has this path." },
    ]);
  });

  it("accepts any path while editing the default behavior", () => {
    expect(
      behaviorSchema([DEFAULT_BEHAVIOR_PATH], true).parse({
        path: DEFAULT_BEHAVIOR_PATH,
        originId: "o",
      }),
    ).toEqual({
      path: DEFAULT_BEHAVIOR_PATH,
      originId: "o",
    });
    expect(behaviorSchema([], true).safeParse({ path: "", originId: "o" }).success).toBe(true);
  });

  it("needs an origin", () => {
    expect(
      issues(behaviorSchema([], true).safeParse({ path: DEFAULT_BEHAVIOR_PATH, originId: "" })),
    ).toEqual([{ path: "originId", message: "Choose an origin." }]);
  });
});

describe("invalidationSchema", () => {
  it("splits lines, trims them, drops blank ones and adds a missing leading /", () => {
    expect(invalidationSchema.parse({ paths: " images/*\n\n  \n/index.html \n*" }).paths).toEqual([
      "/images/*",
      "/index.html",
      "/*",
    ]);
  });

  it("needs at least one path", () => {
    expect(issues(invalidationSchema.safeParse({ paths: "\n  \n" }))).toEqual([
      { path: "paths", message: "Enter at least one path." },
    ]);
    expect(issues(invalidationSchema.safeParse({ paths: "" }))).toEqual([
      { path: "paths", message: "Enter at least one path." },
    ]);
  });
});
