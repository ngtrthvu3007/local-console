import { describe, expect, it } from "vitest";
import type { Distribution, DistributionConfig, Origin } from "@aws-sdk/client-cloudfront";
import {
  BEHAVIOR_ORDER_NOTE,
  behaviorsOf,
  DEFAULT_BEHAVIOR_LAST,
  DEFAULT_BEHAVIOR_LOCKED,
  DISABLED_URL_NOTE,
  DOMAIN_DESCRIPTION,
  errorResponsesOf,
  FUNCTIONS_NOTE,
  INVALIDATION_NOTE,
  isSpa,
  LOCAL_URL_NOTE,
  MANAGED_ALL_VIEWER_EXCEPT_HOST_HEADER_ID,
  MANAGED_CACHING_DISABLED_ID,
  MANAGED_CACHING_OPTIMIZED_ID,
  NO_CACHE_NOTE,
  ORIGIN_TYPE_LOCKED,
  originsOf,
  SPA_DESCRIPTION,
} from "@localconsole/core/cloudfront";
import { DEFAULT_GROUPS } from "../../src/mcp/constants.ts";
import { CLOUDFRONT_TOOLS } from "../../src/mcp/tools/cloudfront.ts";
import { dataOf, errorTextOf, toolKit } from "./toolKit.ts";

const { tool, namesWith, messagesOf, run: kitRun } = toolKit(CLOUDFRONT_TOOLS);

const ID = "E1ABC";
const LOCAL_URL = "http://e1abc.cloudfront.localhost.floci.io:4566/";
const DETAIL_PATH = `/cloudfront/distributions/${ID}`;
const SITE_DOMAIN = "site.s3.us-east-1.amazonaws.com";
const MODIFIED_AT = new Date("2026-12-15T00:00:00Z");

const SITE_ORIGIN: Origin = {
  Id: SITE_DOMAIN,
  DomainName: SITE_DOMAIN,
  OriginPath: "",
  S3OriginConfig: { OriginAccessIdentity: "" },
};
const API_ORIGIN: Origin = {
  Id: "api",
  DomainName: "api.example.com",
  OriginPath: "/v1",
  CustomOriginConfig: { HTTPPort: 80, HTTPSPort: 8443, OriginProtocolPolicy: "https-only" },
};

const CONFIG: DistributionConfig = {
  CallerReference: "test",
  Comment: "web app",
  Enabled: true,
  DefaultRootObject: "index.html",
  Origins: { Quantity: 2, Items: [SITE_ORIGIN, API_ORIGIN] },
  DefaultCacheBehavior: {
    TargetOriginId: SITE_DOMAIN,
    ViewerProtocolPolicy: "allow-all",
    CachePolicyId: MANAGED_CACHING_OPTIMIZED_ID,
  },
  CacheBehaviors: {
    Quantity: 2,
    Items: [
      {
        PathPattern: "/api/*",
        TargetOriginId: "api",
        ViewerProtocolPolicy: "allow-all",
        CachePolicyId: MANAGED_CACHING_DISABLED_ID,
        OriginRequestPolicyId: MANAGED_ALL_VIEWER_EXCEPT_HOST_HEADER_ID,
        FunctionAssociations: { Quantity: 1, Items: [] },
      },
      {
        PathPattern: "/assets/*",
        TargetOriginId: SITE_DOMAIN,
        ViewerProtocolPolicy: "allow-all",
        CachePolicyId: "custom-policy",
      },
    ],
  },
  CustomErrorResponses: {
    Quantity: 2,
    Items: [403, 404].map((ErrorCode) => ({
      ErrorCode,
      ResponsePagePath: "/index.html",
      ResponseCode: "200",
    })),
  },
};

const POLICY_NAMES = {
  cache: new Map([
    [MANAGED_CACHING_OPTIMIZED_ID, "Managed-CachingOptimized"],
    [MANAGED_CACHING_DISABLED_ID, "Managed-CachingDisabled"],
  ]),
  originRequest: new Map([
    [MANAGED_ALL_VIEWER_EXCEPT_HOST_HEADER_ID, "Managed-AllViewerExceptHostHeader"],
  ]),
  responseHeaders: new Map(),
};

const INVALIDATIONS = [
  { Id: "I1", Status: "Completed", CreateTime: new Date("2026-12-14T00:00:00Z") },
  { Id: "I3", Status: "Completed", CreateTime: new Date("2026-12-16T00:00:00Z") },
  { Id: "I2", Status: "Completed", CreateTime: new Date("2026-12-15T00:00:00Z") },
];

function setup(initial: DistributionConfig = CONFIG) {
  const state = { config: initial, saves: 0, invalidated: [] as string[] };
  const distribution = (): Distribution => ({
    Id: ID,
    ARN: `arn:aws:cloudfront::000000000000:distribution/${ID}`,
    Status: "Deployed",
    LastModifiedTime: MODIFIED_AT,
    InProgressInvalidationBatches: 0,
    DomainName: `${ID}.cloudfront.net`,
    DistributionConfig: state.config,
  });
  const services = {
    region: "us-east-1",
    flociPublicUrl: "http://localhost:4566",
    s3: { listBuckets: async () => [{ Name: "site" }, { Name: "media" }] },
    cloudfront: {
      listDistributions: async () => [{ ...distribution(), ...state.config }],
      getDistribution: async (id: string) => (id === ID ? distribution() : null),
      listInvalidations: async () => INVALIDATIONS,
      listPolicyNames: async () => POLICY_NAMES,
      createDistribution: async (config: DistributionConfig) => {
        state.config = config;
        return ID;
      },
      updateDistribution: async (
        _id: string,
        change: (config: DistributionConfig) => DistributionConfig,
      ) => {
        state.config = change(state.config);
        state.saves += 1;
      },
      deleteDistribution: async () => undefined,
      createInvalidation: async (_id: string, paths: string[]) => {
        state.invalidated = paths;
        return { id: "I9", status: "Completed" };
      },
    },
  };

  return { state, services };
}

const run = (name: string, input: unknown, services: object = setup().services) =>
  kitRun(name, input, services);

const data = (...args: Parameters<typeof run>) => dataOf(run(...args));

const SUMMARY = {
  distribution: ID,
  enabled: true,
  description: "web app",
  localUrl: LOCAL_URL,
  modifiedAt: MODIFIED_AT.toISOString(),
};

const errorOf = (...args: Parameters<typeof run>) => errorTextOf(run(...args));

describe("cloudfront tools", () => {
  it("lists the tools in the spec order with their annotations, off by default", () => {
    expect(CLOUDFRONT_TOOLS.tools.map(({ name }) => name)).toEqual([
      "cloudfront_read_distribution",
      "cloudfront_create_distribution",
      "cloudfront_update_distribution",
      "cloudfront_delete_distribution",
      "cloudfront_put_origin",
      "cloudfront_delete_origin",
      "cloudfront_put_behavior",
      "cloudfront_delete_behavior",
      "cloudfront_create_invalidation",
    ]);
    expect(namesWith("readOnlyHint")).toEqual(["cloudfront_read_distribution"]);
    expect(namesWith("destructiveHint")).toEqual([
      "cloudfront_delete_distribution",
      "cloudfront_delete_origin",
      "cloudfront_delete_behavior",
    ]);
    expect(namesWith("idempotentHint")).toEqual([
      "cloudfront_update_distribution",
      "cloudfront_put_origin",
    ]);
    expect(DEFAULT_GROUPS).not.toContain(CLOUDFRONT_TOOLS.id);
  });

  it("puts the UI notes in the descriptions", () => {
    const notes = {
      cloudfront_read_distribution: [LOCAL_URL_NOTE, NO_CACHE_NOTE, FUNCTIONS_NOTE],
      cloudfront_create_distribution: [SPA_DESCRIPTION, LOCAL_URL_NOTE],
      cloudfront_update_distribution: [DISABLED_URL_NOTE],
      cloudfront_delete_distribution: [
        "send enabled: false with cloudfront_update_distribution first",
      ],
      cloudfront_put_origin: [DOMAIN_DESCRIPTION],
      cloudfront_put_behavior: [BEHAVIOR_ORDER_NOTE],
      cloudfront_create_invalidation: [INVALIDATION_NOTE],
    };

    for (const [name, texts] of Object.entries(notes))
      for (const text of texts) expect(tool(name).description).toContain(text);
  });
});

describe("cloudfront_read_distribution", () => {
  const read = (input: object, services?: object) =>
    data("cloudfront_read_distribution", input, services);

  it("lists distributions with origin domains and the local URL, without the fixed status", async () => {
    expect(await read({ method: "list" })).toEqual({
      items: [{ ...SUMMARY, origins: [SITE_DOMAIN, "api.example.com"] }],
    });
  });

  it("pages the list", async () => {
    const { services } = setup();
    const [first] = await services.cloudfront.listDistributions();
    services.cloudfront.listDistributions = async () => [first, { ...first, Id: "E2" }];

    const page = await read({ method: "list", limit: 1 }, services);
    expect(page).toMatchObject({ items: [{ distribution: ID }], nextToken: "1" });
    const next = await read({ method: "list", limit: 1, nextToken: page.nextToken }, services);
    expect(next.items).toMatchObject([{ distribution: "E2" }]);
    expect(next.nextToken).toBeUndefined();
  });

  it("gets one with its origins, error pages and behaviors in order, default last", async () => {
    expect(await read({ method: "get", distribution: ID })).toEqual({
      ...SUMMARY,
      arn: `arn:aws:cloudfront::000000000000:distribution/${ID}`,
      defaultRootObject: "index.html",
      spa: true,
      errorPages: [
        { errorCode: 403, responsePagePath: "/index.html", responseCode: "200" },
        { errorCode: 404, responsePagePath: "/index.html", responseCode: "200" },
      ],
      origins: [
        { id: SITE_DOMAIN, type: "s3", bucket: "site" },
        {
          id: "api",
          type: "custom",
          domain: "api.example.com",
          protocol: "https-only",
          port: 8443,
          path: "/v1",
        },
      ],
      behaviors: [
        {
          path: "/api/*",
          originId: "api",
          cachePolicy: "Managed-CachingDisabled",
          originRequestPolicy: "Managed-AllViewerExceptHostHeader",
          functions: true,
        },
        { path: "/assets/*", originId: SITE_DOMAIN, cachePolicy: "custom-policy" },
        { path: "*", originId: SITE_DOMAIN, cachePolicy: "Managed-CachingOptimized" },
      ],
    });
  });

  it("shows the domain of an S3 origin whose bucket can't be read from it", async () => {
    const DomainName = "site.s3-accelerate.example";
    const { services } = setup({
      ...CONFIG,
      Origins: { Quantity: 1, Items: [{ ...SITE_ORIGIN, DomainName }] },
    });
    const { origins } = await read({ method: "get", distribution: ID }, services);
    expect(origins).toEqual([{ id: SITE_DOMAIN, type: "s3", domain: DomainName }]);
  });

  it("lists invalidations, newest first", async () => {
    const page = await read({ method: "invalidations", distribution: ID, limit: 2 });
    expect(page).toEqual({
      items: [
        { id: "I3", status: "Completed", createdAt: "2026-12-16T00:00:00.000Z" },
        { id: "I2", status: "Completed", createdAt: "2026-12-15T00:00:00.000Z" },
      ],
      nextToken: "2",
    });
  });

  it("links to the list, the distribution or its Invalidations tab", async () => {
    const urlOf = async (input: object) =>
      (await run("cloudfront_read_distribution", input)).structuredContent?.consoleUrl;

    expect(await urlOf({ method: "list" })).toBe("/cloudfront/distributions");
    expect(await urlOf({ method: "get", distribution: ID })).toBe(DETAIL_PATH);
    expect(await urlOf({ method: "invalidations", distribution: ID })).toBe(
      `${DETAIL_PATH}?tab=invalidations`,
    );
  });

  it("needs a distribution unless it lists, and names a missing one", async () => {
    expect(messagesOf("cloudfront_read_distribution", { method: "get" })).toEqual([
      'Enter distribution for method "get".',
    ]);

    const missing = { method: "get", distribution: "nope" };
    expect(await errorOf("cloudfront_read_distribution", missing)).toBe(
      "Distribution nope not found.",
    );
  });
});

describe("cloudfront_create_distribution", () => {
  const name = "cloudfront_create_distribution";

  it("takes only a bucket and fills the form defaults", async () => {
    const { state, services } = setup();
    expect(await data(name, { bucket: "site" }, services)).toEqual({
      distribution: ID,
      localUrl: LOCAL_URL,
    });
    expect(state.config).toMatchObject({
      Comment: "",
      Enabled: true,
      DefaultRootObject: "index.html",
      Origins: { Items: [{ DomainName: SITE_DOMAIN }] },
    });
    expect(isSpa(state.config)).toBe(false);
  });

  it("refuses a missing bucket, a single-page app without a root object and unknown fields", async () => {
    expect(await errorOf(name, { bucket: "nope" })).toBe("Bucket nope doesn't exist.");
    expect(messagesOf(name, { bucket: "site", spa: true, defaultRootObject: "" })).toEqual([
      "Set a default root object first.",
    ]);
    expect(messagesOf(name, { bucket: "site", comment: "x" })).toEqual([
      'Unrecognized key: "comment"',
    ]);
  });
});

describe("cloudfront_update_distribution", () => {
  const name = "cloudfront_update_distribution";
  const ERROR_PAGE = { ErrorCode: 500, ResponsePagePath: "/error.html", ResponseCode: "500" };

  it("keeps the settings it isn't sent and saves settings and enabled together", async () => {
    const { state, services } = setup();
    await data(name, { distribution: ID, description: "new", enabled: false }, services);
    expect(state.saves).toBe(1);
    expect(state.config).toEqual({ ...CONFIG, Comment: "new", Enabled: false });
  });

  it("doesn't blame stored settings the edit leaves alone", async () => {
    for (const DefaultRootObject of ["", "/index.html"]) {
      const { state, services } = setup({ ...CONFIG, DefaultRootObject });
      await data(name, { distribution: ID, description: "new" }, services);
      expect(state.config).toEqual({ ...CONFIG, DefaultRootObject, Comment: "new" });
    }
  });

  it("removes a single fallback page with spa: false", async () => {
    const { state, services } = setup({
      ...CONFIG,
      CustomErrorResponses: { Quantity: 2, Items: [errorResponsesOf(CONFIG)[1], ERROR_PAGE] },
    });
    await data(name, { distribution: ID, spa: false }, services);
    expect(errorResponsesOf(state.config)).toEqual([ERROR_PAGE]);
  });

  it("removes only the single-page app error pages with spa: false", async () => {
    const { state, services } = setup({
      ...CONFIG,
      CustomErrorResponses: {
        Quantity: 3,
        Items: [...errorResponsesOf(CONFIG), ERROR_PAGE],
      },
    });
    await data(name, { distribution: ID, spa: false }, services);
    expect(errorResponsesOf(state.config)).toEqual([ERROR_PAGE]);
  });

  it("doesn't check stored settings when only enabled is sent", async () => {
    const description = "x".repeat(200);
    const { state, services } = setup({ ...CONFIG, Comment: description });
    await data(name, { distribution: ID, enabled: false }, services);
    expect(state.config).toMatchObject({ Comment: description, Enabled: false });
  });

  it("needs something to change and a valid result", async () => {
    expect(messagesOf(name, { distribution: ID })).toEqual([
      "Send description, defaultRootObject, spa or enabled.",
    ]);
    const { state, services } = setup();
    const noRoot = { distribution: ID, defaultRootObject: "" };
    expect(await errorOf(name, noRoot, services)).toContain("Set a default root object first.");
    expect(state.config).toBe(CONFIG);
  });
});

describe("cloudfront_delete_distribution", () => {
  it("returns the deleted ID and links to the list", async () => {
    const result = await run("cloudfront_delete_distribution", { distribution: ID });
    expect(result.structuredContent).toEqual({
      deleted: ID,
      consoleUrl: "/cloudfront/distributions",
    });
  });
});

describe("cloudfront_put_origin", () => {
  const name = "cloudfront_put_origin";
  const put = (input: object, services?: object) =>
    data(name, { distribution: ID, ...input }, services);
  const failing = (input: object, services?: object) =>
    errorOf(name, { distribution: ID, ...input }, services);
  const originOf = (config: DistributionConfig, id: string) =>
    originsOf(config).find((origin) => origin.Id === id);

  it("creates an S3 origin named after its domain", async () => {
    const { state, services } = setup();
    const id = "media.s3.us-east-1.amazonaws.com";
    expect(await put({ bucket: "media", path: "/v1" }, services)).toEqual({ created: true, id });
    expect(originOf(state.config, id)).toMatchObject({ DomainName: id, OriginPath: "/v1" });
  });

  it("creates a custom origin with the sent ID and the port of its protocol", async () => {
    const { state, services } = setup();
    const origin = { id: "web", type: "custom", domain: "example.com", protocol: "https-only" };
    expect(await put(origin, services)).toEqual({ created: true, id: "web" });
    expect(originOf(state.config, "web")).toMatchObject({
      DomainName: "example.com",
      CustomOriginConfig: { OriginProtocolPolicy: "https-only", HTTPSPort: 443 },
    });
  });

  it("edits an origin, keeping the fields it isn't sent", async () => {
    const { state, services } = setup();
    expect(await put({ id: "api", domain: "new.example.com" }, services)).toEqual({
      created: false,
      id: "api",
    });
    expect(originOf(state.config, "api")).toEqual({
      ...API_ORIGIN,
      DomainName: "new.example.com",
    });
    expect(originsOf(state.config)).toHaveLength(2);
  });

  it("moves to the default port of a new protocol unless port is sent", async () => {
    const { state, services } = setup();
    await put({ id: "api", protocol: "http-only" }, services);
    expect(originOf(state.config, "api")?.CustomOriginConfig).toMatchObject({ HTTPPort: 80 });

    await put({ id: "api", protocol: "http-only", port: 3000 }, services);
    expect(originOf(state.config, "api")?.CustomOriginConfig).toMatchObject({ HTTPPort: 3000 });
  });

  it("refuses a port out of range", async () => {
    expect(await failing({ id: "api", port: 70000 })).toContain("Enter a port from 1 to 65535.");
  });

  it("refuses a missing bucket, a taken default ID and another type", async () => {
    expect(await failing({ bucket: "nope" })).toBe("Bucket nope doesn't exist.");
    expect(await failing({ bucket: "site" })).toContain("Another origin has this ID.");
    const toS3 = { id: "api", type: "s3", bucket: "site" };
    expect(await failing(toS3)).toBe(ORIGIN_TYPE_LOCKED);
  });

  it("keeps a custom port when the current protocol is sent again", async () => {
    const { state, services } = setup();
    await put({ id: "api", protocol: "https-only", path: "/v2" }, services);
    expect(originOf(state.config, "api")).toEqual({ ...API_ORIGIN, OriginPath: "/v2" });
  });

  it("names the field a new origin lacks", async () => {
    expect(await failing({})).toContain("bucket: Send a valid value for bucket.");
    expect(await failing({ type: "custom" })).toContain("Enter a host name only");
  });

  it("refuses the fields of the other type instead of dropping them", async () => {
    const { state, services } = setup();
    expect(await failing({ domain: "example.com" }, services)).toBe(
      "domain is for custom origins only: to create one, send type custom.",
    );
    expect(await failing({ id: SITE_DOMAIN, port: 8080 }, services)).toBe(
      "port is for custom origins only: to create one, send type custom.",
    );
    expect(await failing({ id: "api", bucket: "site" }, services)).toBe(
      "bucket is for s3 origins only: to create one, send type s3.",
    );
    expect(state.config).toBe(CONFIG);
  });
});

describe("cloudfront_delete_origin", () => {
  const name = "cloudfront_delete_origin";

  it("refuses an origin a behavior uses, then deletes it", async () => {
    const { state, services } = setup();
    const input = { distribution: ID, id: "api" };
    expect(await errorOf(name, input, services)).toBe("Used by /api/*.");

    await data("cloudfront_delete_behavior", { distribution: ID, path: "/api/*" }, services);
    expect(await data(name, input, services)).toEqual({ deleted: "api" });
    expect(originsOf(state.config)).toEqual([SITE_ORIGIN]);
  });
});

describe("cloudfront_put_behavior", () => {
  const name = "cloudfront_put_behavior";
  const put = (input: object, services?: object) =>
    data(name, { distribution: ID, ...input }, services);
  const failing = (input: object, services?: object) =>
    errorOf(name, { distribution: ID, ...input }, services);

  it("creates a behavior before the default one, on the first origin", async () => {
    const { state, services } = setup();
    expect(await put({ path: "/static/*" }, services)).toEqual({
      created: true,
      behaviors: ["/api/*", "/assets/*", "/static/*", "*"],
    });
    expect(behaviorsOf(state.config)[2]).toMatchObject({
      TargetOriginId: SITE_DOMAIN,
      CachePolicyId: MANAGED_CACHING_OPTIMIZED_ID,
    });
  });

  it("edits the behavior with that path, keeping its policies", async () => {
    const { state, services } = setup();
    expect(await put({ path: "/assets/*", originId: "api" }, services)).toMatchObject({
      created: false,
    });
    expect(behaviorsOf(state.config)[1]).toMatchObject({
      TargetOriginId: "api",
      CachePolicyId: "custom-policy",
    });
  });

  it("renames and moves a behavior in one save, keeping its origin", async () => {
    const { state, services } = setup();
    const change = { originalPath: "/assets/*", path: "/static/*", move: "up" };
    expect(await put(change, services)).toEqual({
      created: false,
      behaviors: ["/static/*", "/api/*", "*"],
    });
    expect(state.saves).toBe(1);
    expect(behaviorsOf(state.config)[0].TargetOriginId).toBe(SITE_DOMAIN);
  });

  it("changes only the origin of the default behavior", async () => {
    const { state, services } = setup();
    expect(await put({ path: "*", originId: "api" }, services)).toMatchObject({ created: false });
    expect(state.config.DefaultCacheBehavior?.TargetOriginId).toBe("api");

    expect(await failing({ path: "*", move: "up" }, services)).toBe(DEFAULT_BEHAVIOR_LAST);
    expect(messagesOf(name, { distribution: ID, path: "/x", originalPath: "*" })).toEqual([
      "The path of the default behavior can't change.",
    ]);
  });

  it("refuses a missing behavior or origin, a taken path and a move past the edge", async () => {
    const { state, services } = setup();
    expect(await failing({ originalPath: "/nope", path: "/x" }, services)).toBe(
      "Behavior /nope doesn't exist in this distribution.",
    );
    expect(await failing({ path: "/x", originId: "nope" }, services)).toBe(
      "Origin nope doesn't exist in this distribution.",
    );
    expect(await failing({ originalPath: "/api/*", path: "/assets/*" }, services)).toContain(
      "Another behavior has this path.",
    );
    expect(await failing({ path: "/api/*", move: "up" }, services)).toBe(
      "/api/* is already first.",
    );
    expect(state.config).toBe(CONFIG);
  });
});

describe("cloudfront_delete_behavior", () => {
  const name = "cloudfront_delete_behavior";

  it("deletes a behavior but not the default one", async () => {
    const { state, services } = setup();
    const input = { distribution: ID, path: "/assets/*" };
    expect(await data(name, input, services)).toEqual({ deleted: "/assets/*" });
    expect(behaviorsOf(state.config)).toMatchObject([
      { PathPattern: "/api/*" },
      { PathPattern: "*" },
    ]);
    expect(await errorOf(name, { distribution: ID, path: "*" }, services)).toBe(
      DEFAULT_BEHAVIOR_LOCKED,
    );
  });
});

describe("cloudfront_create_invalidation", () => {
  const name = "cloudfront_create_invalidation";

  it("invalidates every file by default and adds a missing leading slash", async () => {
    const { state, services } = setup();
    expect(await data(name, { distribution: ID }, services)).toEqual({
      id: "I9",
      status: "Completed",
    });
    expect(state.invalidated).toEqual(["/*"]);

    await data(name, { distribution: ID, paths: ["index.html", "/a/*"] }, services);
    expect(state.invalidated).toEqual(["/index.html", "/a/*"]);
  });
});

describe("links of the write tools", () => {
  it("opens the tab of what changed", async () => {
    const urlOf = async (name: string, input: object) =>
      (await run(name, { distribution: ID, ...input })).structuredContent?.consoleUrl;

    expect(await urlOf("cloudfront_update_distribution", { enabled: false })).toBe(DETAIL_PATH);
    expect(await urlOf("cloudfront_put_origin", { bucket: "media" })).toBe(
      `${DETAIL_PATH}?tab=origins`,
    );
    expect(await urlOf("cloudfront_delete_behavior", { path: "/api/*" })).toBe(
      `${DETAIL_PATH}?tab=behaviors`,
    );
    expect(await urlOf("cloudfront_create_invalidation", {})).toBe(
      `${DETAIL_PATH}?tab=invalidations`,
    );
  });
});

describe("what an edit would otherwise hide", () => {
  it("really sets a protocol sent for a match-viewer origin", async () => {
    const origins = originsOf(CONFIG).map((origin) =>
      origin.CustomOriginConfig
        ? {
            ...origin,
            CustomOriginConfig: {
              ...origin.CustomOriginConfig,
              OriginProtocolPolicy: "match-viewer" as const,
            },
          }
        : origin,
    );
    const policyAfter = async (change: object) => {
      const { state, services } = setup({
        ...CONFIG,
        Origins: { Quantity: origins.length, Items: origins },
      });
      await data("cloudfront_put_origin", { distribution: ID, id: "api", ...change }, services);
      return originsOf(state.config).find(({ Id }) => Id === "api")?.CustomOriginConfig
        ?.OriginProtocolPolicy;
    };

    expect(await policyAfter({ path: "/v2" })).toBe("match-viewer");
    expect(await policyAfter({ protocol: "http-only" })).toBe("http-only");
  });

  it("warns when a cached behavior moves to a custom origin", async () => {
    const moved = { distribution: ID, path: "/assets/*", originId: "api" };
    const cached = (CachePolicyId: string) =>
      setup({
        ...CONFIG,
        CacheBehaviors: {
          Quantity: 1,
          Items: [
            {
              PathPattern: "/assets/*",
              TargetOriginId: SITE_DOMAIN,
              ViewerProtocolPolicy: "allow-all",
              CachePolicyId,
            },
          ],
        },
      }).services;

    expect(
      (await data("cloudfront_put_behavior", moved, cached(MANAGED_CACHING_OPTIMIZED_ID))).warning,
    ).toContain("gets no query string, cookie or Authorization header");
    expect(
      await data("cloudfront_put_behavior", moved, cached(MANAGED_CACHING_DISABLED_ID)),
    ).not.toHaveProperty("warning");
  });
});
