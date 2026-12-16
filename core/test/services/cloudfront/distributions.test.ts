import { describe, expect, it } from "vitest";
import type { DistributionConfig, Origin } from "@aws-sdk/client-cloudfront";
import {
  alreadyFirst,
  alreadyLast,
  DEFAULT_BEHAVIOR_LABEL,
  DEFAULT_BEHAVIOR_LAST,
  DEFAULT_BEHAVIOR_LOCKED,
  DEFAULT_BEHAVIOR_PATH,
  LEGACY_CACHE,
  LOCAL_HOST_SUFFIX,
  MANAGED_ALL_VIEWER_EXCEPT_HOST_HEADER_ID,
  MANAGED_CACHING_DISABLED_ID,
  MANAGED_CACHING_OPTIMIZED_ID,
  ORIGIN_PORTS,
  ORIGIN_PROTOCOLS,
  ORIGIN_TYPE_LOCKED,
  ORIGIN_TYPES,
  SPA_ERROR_CODES,
  SPA_RESPONSE_CODE,
  VIEWER_PROTOCOL_POLICY,
} from "#services/cloudfront/constants.ts";
import {
  behaviorPolicyNames,
  behaviorsOf,
  behaviorsUsing,
  bucketOfOriginDomain,
  defaultOriginId,
  distributionsServing,
  errorResponsesOf,
  firstOriginId,
  hasFunctions,
  isSpa,
  localUrl,
  moveBehavior,
  newDistributionConfig,
  originFormOf,
  originFromForm,
  originTypeOf,
  originsOf,
  otherBehaviorPaths,
  otherOriginIds,
  portOf,
  protocolOf,
  s3OriginDomain,
  settingsFormOf,
  withBehavior,
  withEnabled,
  withOrigin,
  withProtocolPort,
  withoutBehavior,
  withoutOrigin,
  withoutSpa,
  withSettings,
} from "#services/cloudfront/distributions.ts";
import { cloudfrontRoutes } from "#services/cloudfront/paths.ts";
import type { OriginForm } from "#services/cloudfront/schemas.ts";
import { fixture } from "./fixture.ts";

const REGION = "ap-southeast-1";
const BUCKET = "my.site";
const SITE = s3OriginDomain(BUCKET, REGION);
const API = "api";
const ROOT = "index.html";
const [siteOrigin, apiOrigin] = fixture.Origins.Items;
const [apiBehavior, assetsBehavior] = fixture.CacheBehaviors.Items;
const EMPTY: DistributionConfig = {
  CallerReference: "empty",
  Comment: "",
  Enabled: true,
  Origins: undefined,
  DefaultCacheBehavior: undefined,
};
const NO_CODE = { ErrorCode: undefined, ResponsePagePath: "/x.html" };

const missing = (kind: string, name: string) =>
  `${kind} ${name} doesn't exist in this distribution.`;
const WITH_ORIGINS: DistributionConfig = { ...EMPTY, Origins: fixture.Origins };
const spaResponse = (ErrorCode: number, root = ROOT) => ({
  ErrorCode,
  ResponsePagePath: `/${root}`,
  ResponseCode: SPA_RESPONSE_CODE,
});
const withResponses = (
  Items: NonNullable<DistributionConfig["CustomErrorResponses"]>["Items"],
) => ({
  ...fixture,
  CustomErrorResponses: { Quantity: Items?.length ?? 0, Items },
});
const paths = (config: DistributionConfig) => behaviorsOf(config).map((b) => b.PathPattern);

describe("localUrl", () => {
  it("lowercases the ID under the local host suffix and keeps the Floci scheme and port", () => {
    expect(localUrl("http://localhost:4566", "E2ABC")).toBe(
      `http://e2abc.${LOCAL_HOST_SUFFIX}:4566/`,
    );
  });

  it("drops a default port and any path of the Floci URL", () => {
    expect(localUrl("https://10.0.0.5:443/ignored", "E1")).toBe(`https://e1.${LOCAL_HOST_SUFFIX}/`);
  });
});

describe("s3OriginDomain / bucketOfOriginDomain", () => {
  it("builds the regional S3 domain and reads the bucket back", () => {
    expect(SITE).toBe("my.site.s3.ap-southeast-1.amazonaws.com");
    expect(bucketOfOriginDomain(SITE)).toBe(BUCKET);
  });

  it("reads the bucket of the global S3 domain", () => {
    expect(bucketOfOriginDomain("assets.s3.amazonaws.com")).toBe("assets");
  });

  it("returns undefined for website and non-S3 domains", () => {
    expect(bucketOfOriginDomain("site.s3-website-ap-southeast-1.amazonaws.com")).toBeUndefined();
    expect(bucketOfOriginDomain("api.example.com")).toBeUndefined();
    expect(bucketOfOriginDomain("")).toBeUndefined();
  });
});

describe("distributionsServing", () => {
  it("keeps only distributions with an origin on the bucket, skipping missing origins and domains", () => {
    const summaries = [
      { Id: "E1", Origins: { Quantity: 1, Items: [{ Id: "s", DomainName: SITE }] } },
      { Id: "E2", Origins: { Quantity: 1, Items: [{ Id: "x", DomainName: undefined }] } },
      { Id: "E3", Origins: { Quantity: 0, Items: undefined } },
      { Id: "E4" },
      {
        Id: "E5",
        Origins: { Quantity: 1, Items: [{ Id: "o", DomainName: "other.s3.amazonaws.com" }] },
      },
    ];
    expect(distributionsServing(summaries, BUCKET).map((s) => s.Id)).toEqual(["E1"]);
  });
});

describe("originsOf / errorResponsesOf", () => {
  it("returns the items when present", () => {
    expect(originsOf(fixture)).toEqual(fixture.Origins.Items);
    expect(errorResponsesOf(fixture)).toEqual(fixture.CustomErrorResponses.Items);
  });

  it("returns an empty list when the list or its Items is missing", () => {
    expect(originsOf(EMPTY)).toEqual([]);
    expect(originsOf({ ...EMPTY, Origins: { Quantity: 0, Items: undefined } })).toEqual([]);
    expect(errorResponsesOf(EMPTY)).toEqual([]);
    expect(errorResponsesOf({ ...EMPTY, CustomErrorResponses: { Quantity: 0 } })).toEqual([]);
  });
});

describe("behaviorsOf", () => {
  it("lists extra behaviors first and the default last with the default path", () => {
    expect(paths(fixture)).toEqual([
      apiBehavior.PathPattern,
      assetsBehavior.PathPattern,
      DEFAULT_BEHAVIOR_PATH,
    ]);
  });

  it("leaves out the default when there is none and copes with no extra behaviors", () => {
    expect(behaviorsOf(EMPTY)).toEqual([]);
    expect(paths({ ...fixture, CacheBehaviors: { Quantity: 0 } })).toEqual([DEFAULT_BEHAVIOR_PATH]);
  });
});

describe("behaviorsUsing", () => {
  it("names the default first when it targets the origin", () => {
    expect(behaviorsUsing(fixture, SITE)).toEqual([
      DEFAULT_BEHAVIOR_LABEL,
      assetsBehavior.PathPattern,
    ]);
  });

  it("names only extra behaviors when the default targets another origin", () => {
    expect(behaviorsUsing(fixture, API)).toEqual([apiBehavior.PathPattern]);
    expect(behaviorsUsing(fixture, "unused")).toEqual([]);
  });

  it("shows an empty path for a behavior without a path pattern", () => {
    const config: DistributionConfig = {
      ...EMPTY,
      CacheBehaviors: {
        Quantity: 1,
        Items: [
          {
            PathPattern: undefined,
            TargetOriginId: API,
            ViewerProtocolPolicy: VIEWER_PROTOCOL_POLICY,
          },
        ],
      },
    };
    expect(behaviorsUsing(config, API)).toEqual([""]);
  });
});

describe("isSpa", () => {
  it("is true when every SPA code returns the root object with the SPA response code", () => {
    expect(isSpa(withResponses(SPA_ERROR_CODES.map((code) => spaResponse(code))))).toBe(true);
  });

  it("is false when a SPA code is missing, has another response code, or there are no responses", () => {
    const [first, second] = SPA_ERROR_CODES;
    expect(isSpa(withResponses([spaResponse(first)]))).toBe(false);
    expect(
      isSpa(withResponses([spaResponse(first), { ...spaResponse(second), ResponseCode: "404" }])),
    ).toBe(false);
    expect(
      isSpa(withResponses([{ ...spaResponse(second), ErrorCode: undefined }, spaResponse(first)])),
    ).toBe(false);
    expect(isSpa(EMPTY)).toBe(false);
  });
});

describe("withSettings", () => {
  it("keeps error pages when only the description changes", () => {
    const only403 = {
      ...fixture,
      CustomErrorResponses: {
        Quantity: 1,
        Items: [{ ErrorCode: 403, ResponsePagePath: "/index.html", ResponseCode: "200" }],
      },
    };
    const kept = withSettings(only403, {
      description: "new",
      defaultRootObject: "index.html",
      spa: false,
    });
    expect(kept.CustomErrorResponses).toEqual(only403.CustomErrorResponses);

    const nested = {
      ...fixture,
      CustomErrorResponses: {
        Quantity: 2,
        Items: [403, 404].map((ErrorCode) => ({
          ErrorCode,
          ResponsePagePath: "/app/index.html",
          ResponseCode: "200",
          ErrorCachingMinTTL: 0,
        })),
      },
    };
    const same = withSettings(nested, {
      description: "new",
      defaultRootObject: "index.html",
      spa: true,
    });
    expect(same.CustomErrorResponses).toEqual(nested.CustomErrorResponses);

    const moved = withSettings(nested, {
      description: "",
      defaultRootObject: "app.html",
      spa: true,
    });
    expect(moved.CustomErrorResponses).toEqual(nested.CustomErrorResponses);
  });

  it.each([
    ["both codes", SPA_ERROR_CODES, true],
    ["one code, as IaC can set it", SPA_ERROR_CODES.slice(0, 1), false],
  ])("moves the pages that served the old root object: %s", (_case, codes, spa) => {
    const config = {
      ...withResponses(codes.map((code) => ({ ...spaResponse(code), ErrorCachingMinTTL: 5 }))),
      DefaultRootObject: ROOT,
    };
    const next = withSettings(config, { description: "", defaultRootObject: "app.html", spa });

    expect(errorResponsesOf(next)).toEqual(
      codes.map((code) => ({ ...spaResponse(code, "app.html"), ErrorCachingMinTTL: 5 })),
    );
  });

  it("withoutSpa also removes a single fallback page", () => {
    const config = withResponses([spaResponse(SPA_ERROR_CODES[1]), NO_CODE]);
    expect(errorResponsesOf(withoutSpa(config))).toEqual([NO_CODE]);
  });

  it("changes only description and root object when SPA and root object stay the same", () => {
    const next = withSettings(fixture, { description: "new", defaultRootObject: ROOT, spa: false });
    expect(next).toEqual({ ...fixture, Comment: "new", DefaultRootObject: ROOT });
  });

  it("turning SPA on replaces SPA-code pages, keeps other codes and existing SPA-code fields", () => {
    const [first, second] = SPA_ERROR_CODES;
    const config = withResponses([
      {
        ErrorCode: first,
        ResponsePagePath: "/denied.html",
        ResponseCode: "403",
        ErrorCachingMinTTL: 5,
      },
      { ErrorCode: 500, ResponsePagePath: "/error.html", ResponseCode: "500" },
    ]);
    const next = withSettings(config, {
      description: "",
      defaultRootObject: "app.html",
      spa: true,
    });
    expect(next.CustomErrorResponses).toEqual({
      Quantity: 3,
      Items: [
        { ErrorCode: 500, ResponsePagePath: "/error.html", ResponseCode: "500" },
        { ...spaResponse(first, "app.html"), ErrorCachingMinTTL: 5 },
        spaResponse(second, "app.html"),
      ],
    });
    expect(isSpa(next)).toBe(true);
  });

  it("turning SPA on keeps pages without an error code", () => {
    const next = withSettings(withResponses([NO_CODE]), {
      description: "",
      defaultRootObject: ROOT,
      spa: true,
    });
    expect(errorResponsesOf(next)).toEqual([
      NO_CODE,
      ...SPA_ERROR_CODES.map((code) => spaResponse(code)),
    ]);
  });

  it("turning SPA off removes only the SPA entries", () => {
    const notFound = {
      ErrorCode: SPA_ERROR_CODES[1],
      ResponsePagePath: "/404.html",
      ResponseCode: "404",
    };
    const config = withResponses([
      spaResponse(SPA_ERROR_CODES[0]),
      notFound,
      NO_CODE,
      spaResponse(SPA_ERROR_CODES[1]),
    ]);
    const next = withSettings(
      { ...config, DefaultRootObject: ROOT },
      { description: "", defaultRootObject: ROOT, spa: false },
    );
    expect(errorResponsesOf(next)).toEqual([notFound, NO_CODE]);
  });

  it("rewrites the list when only the root object changes, keeping non-SPA pages", () => {
    const next = withSettings(fixture, {
      description: "",
      defaultRootObject: "home.html",
      spa: false,
    });
    expect(next).toMatchObject({ DefaultRootObject: "home.html" });
    expect(next.CustomErrorResponses).toEqual(fixture.CustomErrorResponses);
  });

  it("writes an empty list with a zero Quantity when nothing is left", () => {
    const next = withSettings(EMPTY, { description: "", defaultRootObject: ROOT, spa: false });
    expect(next.CustomErrorResponses).toEqual({ Quantity: 0, Items: [] });
  });
});

describe("withOrigin", () => {
  it("merges into the origin with the same Id and its custom config", () => {
    const next = withOrigin(fixture, {
      Id: API,
      DomainName: "api2.example.com",
      CustomOriginConfig: {
        HTTPPort: 8080,
        HTTPSPort: 443,
        OriginProtocolPolicy: ORIGIN_PROTOCOLS.http,
      },
    });
    expect(originsOf(next)[1]).toEqual({
      ...apiOrigin,
      DomainName: "api2.example.com",
      CustomOriginConfig: {
        ...apiOrigin.CustomOriginConfig,
        HTTPPort: 8080,
        OriginProtocolPolicy: ORIGIN_PROTOCOLS.http,
      },
    });
    expect(next.Origins?.Quantity).toBe(2);
  });

  it("drops the custom config when the edited origin has none", () => {
    const next = withOrigin(fixture, {
      Id: API,
      DomainName: SITE,
      S3OriginConfig: { OriginAccessIdentity: "" },
    });
    expect(originsOf(next)[1].CustomOriginConfig).toBeUndefined();
    expect(originsOf(next)[1].CustomHeaders).toEqual(apiOrigin.CustomHeaders);
  });

  it("appends a new origin unless replace is set", () => {
    const origin = { Id: "new", DomainName: "new.example.com" };
    expect(originsOf(withOrigin(fixture, origin))).toEqual([siteOrigin, apiOrigin, origin]);
    expect(originsOf(withOrigin(EMPTY, origin))).toEqual([origin]);
    expect(() => withOrigin(fixture, origin, { replace: true })).toThrow(missing("Origin", "new"));
  });

  it("names an empty Id when the replaced origin has none", () => {
    expect(() =>
      withOrigin(fixture, { Id: undefined, DomainName: "x" }, { replace: true }),
    ).toThrow(missing("Origin", ""));
  });

  it("replaces an origin that still exists", () => {
    const next = withOrigin(
      fixture,
      { Id: siteOrigin.Id, DomainName: SITE, OriginPath: "/v2" },
      { replace: true },
    );
    expect(originsOf(next)[0]).toEqual({
      ...siteOrigin,
      OriginPath: "/v2",
      CustomOriginConfig: undefined,
    });
  });
});

describe("originTypeOf / protocolOf / portOf", () => {
  it("is S3 only with S3OriginConfig", () => {
    expect(originTypeOf(siteOrigin)).toBe(ORIGIN_TYPES.s3);
    expect(originTypeOf(apiOrigin)).toBe(ORIGIN_TYPES.custom);
  });

  it("is HTTPS only for https-only, HTTP otherwise", () => {
    expect(protocolOf(apiOrigin)).toBe(ORIGIN_PROTOCOLS.https);
    const policy = (OriginProtocolPolicy: "http-only" | "match-viewer") =>
      protocolOf({
        Id: API,
        DomainName: "x",
        CustomOriginConfig: { HTTPPort: 80, HTTPSPort: 443, OriginProtocolPolicy },
      });
    expect(policy("http-only")).toBe(ORIGIN_PROTOCOLS.http);
    expect(policy("match-viewer")).toBe(ORIGIN_PROTOCOLS.http);
    expect(protocolOf(siteOrigin)).toBe(ORIGIN_PROTOCOLS.http);
  });

  it("reads the port of the protocol and falls back to its default", () => {
    const custom = {
      Id: API,
      DomainName: "x",
      CustomOriginConfig: {
        HTTPPort: 8080,
        HTTPSPort: 8443,
        OriginProtocolPolicy: ORIGIN_PROTOCOLS.https,
      },
    };
    expect(portOf(custom, ORIGIN_PROTOCOLS.https)).toBe(8443);
    expect(portOf(custom, ORIGIN_PROTOCOLS.http)).toBe(8080);
    expect(portOf(siteOrigin, ORIGIN_PROTOCOLS.https)).toBe(ORIGIN_PORTS[ORIGIN_PROTOCOLS.https]);
    expect(portOf(siteOrigin, ORIGIN_PROTOCOLS.http)).toBe(ORIGIN_PORTS[ORIGIN_PROTOCOLS.http]);
  });
});

describe("originFromForm", () => {
  const s3Form: OriginForm = {
    type: ORIGIN_TYPES.s3,
    bucket: BUCKET,
    domain: "",
    protocol: ORIGIN_PROTOCOLS.http,
    port: "80",
    path: "/web",
    id: "site",
  };
  const customForm: OriginForm = {
    type: ORIGIN_TYPES.custom,
    bucket: "",
    domain: "api.example.com",
    protocol: ORIGIN_PROTOCOLS.https,
    port: "8443",
    path: "",
    id: API,
  };

  it("creates an S3 origin on the regional domain with an empty OAI", () => {
    expect(originFromForm(s3Form, REGION)).toEqual({
      Id: "site",
      OriginPath: "/web",
      DomainName: SITE,
      S3OriginConfig: { OriginAccessIdentity: "" },
    });
  });

  it("keeps the current domain of the same bucket and leaves S3OriginConfig to the merge", () => {
    const global = {
      Id: "site",
      DomainName: "my.site.s3.amazonaws.com",
      S3OriginConfig: { OriginAccessIdentity: "" },
    };
    expect(originFromForm(s3Form, REGION, global)).toEqual({
      Id: "site",
      OriginPath: "/web",
      DomainName: "my.site.s3.amazonaws.com",
    });
  });

  it("uses the regional domain when the bucket changes or the current origin has no domain", () => {
    const S3OriginConfig = { OriginAccessIdentity: "" };
    const other = { Id: "site", DomainName: "other.s3.amazonaws.com", S3OriginConfig };
    expect(originFromForm(s3Form, REGION, other).DomainName).toBe(SITE);
    expect(
      originFromForm(s3Form, REGION, { Id: "site", DomainName: undefined, S3OriginConfig })
        .DomainName,
    ).toBe(SITE);
  });

  it("creates an HTTPS custom origin with the default HTTP port", () => {
    expect(originFromForm(customForm, REGION)).toEqual({
      Id: API,
      OriginPath: "",
      DomainName: "api.example.com",
      CustomOriginConfig: {
        OriginProtocolPolicy: ORIGIN_PROTOCOLS.https,
        HTTPPort: ORIGIN_PORTS[ORIGIN_PROTOCOLS.http],
        HTTPSPort: 8443,
      },
    });
  });

  it("creates an HTTP custom origin with the default HTTPS port", () => {
    const form = { ...customForm, protocol: ORIGIN_PROTOCOLS.http, port: "8080" };
    expect(originFromForm(form, REGION).CustomOriginConfig).toEqual({
      OriginProtocolPolicy: ORIGIN_PROTOCOLS.http,
      HTTPPort: 8080,
      HTTPSPort: ORIGIN_PORTS[ORIGIN_PROTOCOLS.https],
    });
  });

  it("keeps the current policy while the protocol stays and the other protocol's port", () => {
    const viewer = {
      Id: API,
      DomainName: "api.example.com",
      CustomOriginConfig: {
        HTTPPort: 8080,
        HTTPSPort: 9443,
        OriginProtocolPolicy: "match-viewer" as const,
      },
    };
    const http = { ...customForm, protocol: ORIGIN_PROTOCOLS.http, port: "81" };
    expect(originFromForm(http, REGION, viewer).CustomOriginConfig).toEqual({
      OriginProtocolPolicy: "match-viewer",
      HTTPPort: 81,
      HTTPSPort: 9443,
    });
    expect(originFromForm(customForm, REGION, viewer).CustomOriginConfig).toEqual({
      OriginProtocolPolicy: ORIGIN_PROTOCOLS.https,
      HTTPPort: 8080,
      HTTPSPort: 8443,
    });
  });

  it("uses the form protocol when the current origin has no policy or no custom config", () => {
    const noPolicy: Origin = {
      Id: API,
      DomainName: "x",
      CustomOriginConfig: { HTTPPort: 80, HTTPSPort: 443, OriginProtocolPolicy: undefined },
    };
    const http = { ...customForm, protocol: ORIGIN_PROTOCOLS.http, port: "80" };
    expect(originFromForm(http, REGION, noPolicy).CustomOriginConfig?.OriginProtocolPolicy).toBe(
      ORIGIN_PROTOCOLS.http,
    );
    expect(
      originFromForm(customForm, REGION, { Id: API, DomainName: "x" }).CustomOriginConfig,
    ).toEqual({
      OriginProtocolPolicy: ORIGIN_PROTOCOLS.https,
      HTTPPort: ORIGIN_PORTS[ORIGIN_PROTOCOLS.http],
      HTTPSPort: 8443,
    });
  });

  it("fails when the edit changes the origin type", () => {
    expect(() => originFromForm(customForm, REGION, siteOrigin)).toThrow(ORIGIN_TYPE_LOCKED);
    expect(() => originFromForm(s3Form, REGION, apiOrigin)).toThrow(ORIGIN_TYPE_LOCKED);
  });
});

describe("withoutOrigin", () => {
  it("removes the origin and updates Quantity", () => {
    const unused = withoutBehavior(fixture, apiBehavior.PathPattern);
    expect(withoutOrigin(unused, API).Origins).toEqual({ Quantity: 1, Items: [siteOrigin] });
  });

  it("fails while behaviors use the origin, naming them", () => {
    expect(() => withoutOrigin(fixture, API)).toThrow(`Used by ${apiBehavior.PathPattern}.`);
  });

  it("fails when the origin is gone", () => {
    expect(() => withoutOrigin(fixture, "gone")).toThrow(missing("Origin", "gone"));
    expect(() => withoutOrigin(EMPTY, "gone")).toThrow(missing("Origin", "gone"));
  });
});

describe("withBehavior", () => {
  it("points the default behavior at another origin and keeps its other fields", () => {
    const next = withBehavior(fixture, {
      originalPath: DEFAULT_BEHAVIOR_PATH,
      path: DEFAULT_BEHAVIOR_PATH,
      originId: API,
    });
    expect(next.DefaultCacheBehavior).toEqual({
      ...fixture.DefaultCacheBehavior,
      TargetOriginId: API,
    });
  });

  it("creates a default behavior when the config has none", () => {
    const next = withBehavior(WITH_ORIGINS, {
      originalPath: DEFAULT_BEHAVIOR_PATH,
      path: DEFAULT_BEHAVIOR_PATH,
      originId: API,
    });
    expect(next.DefaultCacheBehavior).toEqual({
      TargetOriginId: API,
      ViewerProtocolPolicy: VIEWER_PROTOCOL_POLICY,
    });
  });

  it("adds a behavior with no-cache policies for a custom origin", () => {
    const next = withBehavior(fixture, { path: "/new/*", originId: API });
    expect(next.CacheBehaviors?.Quantity).toBe(3);
    expect(next.CacheBehaviors?.Items?.[2]).toEqual({
      PathPattern: "/new/*",
      TargetOriginId: API,
      ViewerProtocolPolicy: VIEWER_PROTOCOL_POLICY,
      CachePolicyId: MANAGED_CACHING_DISABLED_ID,
      OriginRequestPolicyId: MANAGED_ALL_VIEWER_EXCEPT_HOST_HEADER_ID,
    });
  });

  it("adds a behavior with the caching policy for an S3 origin, also as the first one", () => {
    const expected = (originId: string) => ({
      PathPattern: "/new/*",
      TargetOriginId: originId,
      ViewerProtocolPolicy: VIEWER_PROTOCOL_POLICY,
      CachePolicyId: MANAGED_CACHING_OPTIMIZED_ID,
    });
    expect(
      withBehavior(fixture, { path: "/new/*", originId: SITE }).CacheBehaviors?.Items?.[2],
    ).toEqual(expected(SITE));
    expect(
      withBehavior(WITH_ORIGINS, { originalPath: "", path: "/new/*", originId: SITE })
        .CacheBehaviors,
    ).toEqual({
      Quantity: 1,
      Items: [expected(SITE)],
    });
  });

  it("edits only path and origin of an existing behavior, in place", () => {
    const next = withBehavior(fixture, {
      originalPath: apiBehavior.PathPattern,
      path: "/v1/*",
      originId: SITE,
    });
    expect(next.CacheBehaviors?.Items).toEqual([
      { ...apiBehavior, PathPattern: "/v1/*", TargetOriginId: SITE },
      assetsBehavior,
    ]);
  });

  it("fails when the edited behavior is gone", () => {
    expect(() =>
      withBehavior(fixture, { originalPath: "/gone/*", path: "/x/*", originId: API }),
    ).toThrow(missing("Behavior", "/gone/*"));
  });

  it("fails when the origin is gone, also for the default behavior", () => {
    expect(() => withBehavior(fixture, { path: "/x/*", originId: "gone" })).toThrow(
      missing("Origin", "gone"),
    );
    expect(() =>
      withBehavior(EMPTY, {
        originalPath: DEFAULT_BEHAVIOR_PATH,
        path: DEFAULT_BEHAVIOR_PATH,
        originId: API,
      }),
    ).toThrow(missing("Origin", API));
  });
});

describe("withoutBehavior", () => {
  it("removes the behavior and updates Quantity", () => {
    expect(withoutBehavior(fixture, apiBehavior.PathPattern).CacheBehaviors).toEqual({
      Quantity: 1,
      Items: [assetsBehavior],
    });
  });

  it("fails when the behavior is gone, also with no behaviors at all", () => {
    expect(() => withoutBehavior(fixture, "/gone/*")).toThrow(missing("Behavior", "/gone/*"));
    expect(() => withoutBehavior(EMPTY, "/gone/*")).toThrow(missing("Behavior", "/gone/*"));
  });

  it("fails for the default behavior", () => {
    expect(() => withoutBehavior(fixture, DEFAULT_BEHAVIOR_PATH)).toThrow(DEFAULT_BEHAVIOR_LOCKED);
  });
});

describe("moveBehavior", () => {
  it("moves a behavior up or down, the default stays last", () => {
    const order = [assetsBehavior.PathPattern, apiBehavior.PathPattern, DEFAULT_BEHAVIOR_PATH];
    expect(paths(moveBehavior(fixture, apiBehavior.PathPattern, 1))).toEqual(order);
    expect(paths(moveBehavior(fixture, assetsBehavior.PathPattern, -1))).toEqual(order);
  });

  it("fails at either end and for the default behavior", () => {
    expect(() => moveBehavior(fixture, assetsBehavior.PathPattern, 1)).toThrow(
      alreadyLast(assetsBehavior.PathPattern),
    );
    expect(() => moveBehavior(fixture, apiBehavior.PathPattern, -1)).toThrow(
      alreadyFirst(apiBehavior.PathPattern),
    );
    expect(() => moveBehavior(fixture, DEFAULT_BEHAVIOR_PATH, -1)).toThrow(DEFAULT_BEHAVIOR_LAST);
  });

  it("fails when the behavior is gone", () => {
    expect(() => moveBehavior(fixture, "/gone/*", 1)).toThrow(missing("Behavior", "/gone/*"));
  });
});

describe("otherOriginIds / otherBehaviorPaths / firstOriginId", () => {
  it("lists the other origin IDs and extra paths, leaving out the edited one", () => {
    expect(otherOriginIds(fixture)).toEqual([SITE, API]);
    expect(otherOriginIds(fixture, API)).toEqual([SITE]);
    expect(otherBehaviorPaths(fixture)).toEqual([
      apiBehavior.PathPattern,
      assetsBehavior.PathPattern,
    ]);
    expect(otherBehaviorPaths(fixture, apiBehavior.PathPattern)).toEqual([
      assetsBehavior.PathPattern,
    ]);
  });

  it("picks the first origin, empty without origins", () => {
    expect(firstOriginId(fixture)).toBe(SITE);
    expect(firstOriginId(EMPTY)).toBe("");
  });
});

describe("originFormOf / settingsFormOf", () => {
  it("fills the origin form from an S3 and a custom origin", () => {
    expect(originFormOf(siteOrigin)).toEqual({
      type: ORIGIN_TYPES.s3,
      bucket: BUCKET,
      domain: SITE,
      protocol: ORIGIN_PROTOCOLS.http,
      port: String(ORIGIN_PORTS[ORIGIN_PROTOCOLS.http]),
      path: "",
      id: SITE,
    });
    expect(originFormOf(apiOrigin)).toMatchObject({
      type: ORIGIN_TYPES.custom,
      bucket: "",
      domain: "api.example.com",
      protocol: ORIGIN_PROTOCOLS.https,
      port: "443",
      path: "/v1",
    });
  });

  it("fills the settings form from the config", () => {
    expect(settingsFormOf(fixture)).toEqual({
      description: "web app",
      defaultRootObject: ROOT,
      spa: false,
    });
    expect(settingsFormOf(EMPTY)).toEqual({ description: "", defaultRootObject: "", spa: false });
  });
});

describe("defaultOriginId / withProtocolPort", () => {
  it("names an origin after its S3 domain or its custom domain", () => {
    expect(defaultOriginId({ type: ORIGIN_TYPES.s3, bucket: BUCKET, domain: "" }, REGION)).toBe(
      SITE,
    );
    expect(defaultOriginId({ type: ORIGIN_TYPES.s3, bucket: "", domain: "x" }, REGION)).toBe("");
    expect(defaultOriginId({ type: ORIGIN_TYPES.custom, bucket: "", domain: "x" }, REGION)).toBe(
      "x",
    );
  });

  it("gives a new protocol its port unless a port is sent", () => {
    const form = originFormOf(apiOrigin);
    expect(withProtocolPort(form, { protocol: ORIGIN_PROTOCOLS.http }).port).toBe(
      String(ORIGIN_PORTS[ORIGIN_PROTOCOLS.http]),
    );
    expect(withProtocolPort(form, { protocol: ORIGIN_PROTOCOLS.http, port: "8080" }).port).toBe(
      "8080",
    );
    expect(withProtocolPort(form, { path: "/v2" })).toEqual({ ...form, path: "/v2" });
  });

  it("keeps a custom port when the current protocol is sent again", () => {
    const form = { ...originFormOf(apiOrigin), port: "8443" };
    expect(withProtocolPort(form, { protocol: ORIGIN_PROTOCOLS.https }).port).toBe("8443");
  });
});

describe("hasFunctions / behaviorPolicyNames", () => {
  it("is true only with function associations", () => {
    expect(hasFunctions(apiBehavior)).toBe(true);
    expect(hasFunctions(assetsBehavior)).toBe(false);
  });

  it("names policies, falls back to the ID and marks legacy cache settings", () => {
    const names = {
      cache: new Map([[String(apiBehavior.CachePolicyId), "Managed-CachingDisabled"]]),
      originRequest: new Map<string, string>(),
      responseHeaders: new Map<string, string>(),
    };
    expect(behaviorPolicyNames(apiBehavior, names)).toEqual({
      cachePolicy: "Managed-CachingDisabled",
      originRequestPolicy: undefined,
      responseHeadersPolicy: undefined,
    });
    expect(behaviorPolicyNames({ ...apiBehavior, OriginRequestPolicyId: "x" })).toMatchObject({
      cachePolicy: apiBehavior.CachePolicyId,
      originRequestPolicy: "x",
    });
    expect(
      behaviorPolicyNames({
        ...apiBehavior,
        ForwardedValues: { QueryString: false, Cookies: undefined },
      }).cachePolicy,
    ).toBe(LEGACY_CACHE);
  });
});

describe("withEnabled", () => {
  it("sets Enabled and keeps the rest", () => {
    expect(withEnabled(fixture, false)).toEqual({ ...fixture, Enabled: false });
    expect(withEnabled({ ...fixture, Enabled: false }, true)).toEqual(fixture);
  });
});

describe("newDistributionConfig", () => {
  const input = { bucket: "b", region: REGION, description: "web", defaultRootObject: ROOT };
  const domain = s3OriginDomain("b", REGION);

  it("serves the bucket through one S3 origin and the cached default behavior", () => {
    const config = newDistributionConfig({ ...input, spa: false });
    expect(config).toEqual({
      CallerReference: expect.any(String),
      Comment: "web",
      DefaultRootObject: ROOT,
      Enabled: true,
      Origins: {
        Quantity: 1,
        Items: [
          {
            Id: domain,
            DomainName: domain,
            OriginPath: "",
            S3OriginConfig: { OriginAccessIdentity: "" },
          },
        ],
      },
      DefaultCacheBehavior: {
        TargetOriginId: domain,
        ViewerProtocolPolicy: VIEWER_PROTOCOL_POLICY,
        CachePolicyId: MANAGED_CACHING_OPTIMIZED_ID,
      },
      CustomErrorResponses: { Quantity: 0, Items: [] },
    });
  });

  it("adds the SPA error pages when SPA is on", () => {
    const config = newDistributionConfig({ ...input, spa: true });
    expect(errorResponsesOf(config)).toEqual(SPA_ERROR_CODES.map((code) => spaResponse(code)));
  });

  it("uses a new caller reference each time", () => {
    const first = newDistributionConfig({ ...input, spa: false });
    const second = newDistributionConfig({ ...input, spa: false });
    expect(first.CallerReference).not.toBe(second.CallerReference);
  });
});

describe("cloudfrontRoutes", () => {
  it("builds distribution links", () => {
    expect(cloudfrontRoutes.distribution("E2ABC")).toBe("/cloudfront/distributions/E2ABC");
    expect(cloudfrontRoutes.createDistribution("my.site")).toBe(
      "/cloudfront/distributions/create?bucket=my.site",
    );
    expect(cloudfrontRoutes.createDistribution()).toBe("/cloudfront/distributions/create");
  });
});
