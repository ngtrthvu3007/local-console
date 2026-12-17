import type {
  CacheBehavior,
  CustomErrorResponse,
  DefaultCacheBehavior,
  DistributionConfig,
  DistributionSummary,
  Origin,
} from "@aws-sdk/client-cloudfront";
import type { z } from "zod";
import { moveAt } from "#shared/utils/array.ts";
import { usedByText } from "#shared/utils/format.ts";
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
  type OriginProtocol,
  type OriginType,
} from "./constants.ts";
import type { PolicyNames } from "./operations/policies.ts";
import type { OriginForm, settingsSchema } from "./schemas.ts";

// CloudFront requires resending the whole config, so these helpers keep fields the console doesn't show
// (OAC, headers, functions, ForwardedValues…) and change only the edited part

// Floci drops Items for empty lists; AWS requires Quantity to match Items (Floci doesn't check)
const listOf = <T>(items: T[]) => ({ Quantity: items.length, Items: items });

const missing = (kind: string, name: string) =>
  new Error(`${kind} ${name} doesn't exist in this distribution.`);

// Both S3 domain forms Floci serves from its own S3
const S3_ORIGIN_DOMAIN = /^(.+)\.s3(?:\.[a-z0-9-]+)?\.amazonaws\.com$/;

// Host is always *.cloudfront.localhost.floci.io; take only scheme + port from Floci, since the host of
// FLOCI_PUBLIC_URL may be an IP
export function localUrl(flociPublicUrl: string, id: string): string {
  const url = new URL(flociPublicUrl);
  url.hostname = `${id.toLowerCase()}.${LOCAL_HOST_SUFFIX}`;
  return `${url.origin}/`;
}

export const s3OriginDomain = (bucket: string, region: string) =>
  `${bucket}.s3.${region}.amazonaws.com`;

export const bucketOfOriginDomain = (domain: string): string | undefined =>
  S3_ORIGIN_DOMAIN.exec(domain)?.[1];

export const distributionsServing = <
  T extends Pick<DistributionSummary, "Id"> & { Origins?: DistributionSummary["Origins"] },
>(
  summaries: readonly T[],
  bucket: string,
) =>
  summaries.filter((summary) =>
    (summary.Origins?.Items ?? []).some(
      (origin) => bucketOfOriginDomain(origin.DomainName ?? "") === bucket,
    ),
  );

export const originsOf = (config: DistributionConfig): Origin[] => config.Origins?.Items ?? [];

export const errorResponsesOf = (config: DistributionConfig): CustomErrorResponse[] =>
  config.CustomErrorResponses?.Items ?? [];

const extraBehaviorsOf = (config: DistributionConfig): CacheBehavior[] =>
  config.CacheBehaviors?.Items ?? [];

export function behaviorsOf(config: DistributionConfig): CacheBehavior[] {
  const fallback = config.DefaultCacheBehavior;
  const defaults = fallback ? [{ ...fallback, PathPattern: DEFAULT_BEHAVIOR_PATH }] : [];
  return [...extraBehaviorsOf(config), ...defaults];
}

export function behaviorsUsing(config: DistributionConfig, originId: string): string[] {
  const usesDefault = config.DefaultCacheBehavior?.TargetOriginId === originId;
  const extras = extraBehaviorsOf(config)
    .filter((behavior) => behavior.TargetOriginId === originId)
    .map((behavior) => behavior.PathPattern ?? "");
  return usesDefault ? [DEFAULT_BEHAVIOR_LABEL, ...extras] : extras;
}

const isSpaResponse = (response: CustomErrorResponse) =>
  SPA_ERROR_CODES.includes(response.ErrorCode ?? 0) && response.ResponseCode === SPA_RESPONSE_CODE;

export const isSpa = (config: DistributionConfig) =>
  SPA_ERROR_CODES.every((code) =>
    errorResponsesOf(config).some(
      (response) => response.ErrorCode === code && isSpaResponse(response),
    ),
  );

export type DistributionSettings = z.output<typeof settingsSchema>;

const withResponses = (config: DistributionConfig, responses: CustomErrorResponse[]) => ({
  ...config,
  CustomErrorResponses: listOf(responses),
});

/** Keeps the other error pages, like 404 → /404.html of a static site. */
export const withoutSpa = (config: DistributionConfig): DistributionConfig =>
  withResponses(
    config,
    errorResponsesOf(config).filter((response) => !isSpaResponse(response)),
  );

/**
 * Error pages change only with what they follow: turning SPA on or off, or a page that served the old root
 * object. Others (only 403, or a page at /app/index.html) come from IaC and survive every other edit.
 */
export function withSettings(
  config: DistributionConfig,
  { description, defaultRootObject, spa }: DistributionSettings,
): DistributionConfig {
  const settings = { ...config, Comment: description, DefaultRootObject: defaultRootObject };
  const responses = errorResponsesOf(config);
  const page = `/${defaultRootObject}`;

  if (spa === isSpa(config)) {
    const oldPage = `/${config.DefaultRootObject}`;
    const followsRoot = (response: CustomErrorResponse) =>
      isSpaResponse(response) && response.ResponsePagePath === oldPage;
    if (!defaultRootObject || oldPage === page) return settings;

    return withResponses(
      settings,
      responses.map((response) =>
        followsRoot(response) ? { ...response, ResponsePagePath: page } : response,
      ),
    );
  }
  if (!spa) return withoutSpa(settings);

  return withResponses(settings, [
    ...responses.filter((response) => !SPA_ERROR_CODES.includes(response.ErrorCode ?? 0)),
    ...SPA_ERROR_CODES.map((code) => ({
      ...responses.find((response) => response.ErrorCode === code),
      ErrorCode: code,
      ResponsePagePath: page,
      ResponseCode: SPA_RESPONSE_CODE,
    })),
  ]);
}

// Merge into the origin with the same Id to keep timeouts, headers, OAC… With replace, fail if the edited
// origin is gone from the new config instead of silently adding it back
export function withOrigin(
  config: DistributionConfig,
  origin: Origin,
  { replace = false }: { replace?: boolean } = {},
): DistributionConfig {
  const origins = originsOf(config);
  const index = origins.findIndex((current) => current.Id === origin.Id);
  if (replace && index < 0) throw missing("Origin", origin.Id ?? "");

  const current = origins[index];
  const next = current
    ? {
        ...current,
        ...origin,
        CustomOriginConfig: origin.CustomOriginConfig && {
          ...current.CustomOriginConfig,
          ...origin.CustomOriginConfig,
        },
      }
    : origin;

  return {
    ...config,
    Origins: listOf(current ? origins.with(index, next) : [...origins, next]),
  };
}

// CDK sets S3OriginConfig even with OAC, so it alone identifies an S3 origin
export const originTypeOf = (origin: Origin): OriginType =>
  origin.S3OriginConfig ? ORIGIN_TYPES.s3 : ORIGIN_TYPES.custom;

export const protocolOf = (origin: Origin): OriginProtocol =>
  origin.CustomOriginConfig?.OriginProtocolPolicy === ORIGIN_PROTOCOLS.https
    ? ORIGIN_PROTOCOLS.https
    : ORIGIN_PROTOCOLS.http;

export const portOf = (origin: Origin, protocol: OriginProtocol) =>
  (protocol === ORIGIN_PROTOCOLS.https
    ? origin.CustomOriginConfig?.HTTPSPort
    : origin.CustomOriginConfig?.HTTPPort) ?? ORIGIN_PORTS[protocol];

// On edit keep what the user didn't change: the global S3 domain for the same bucket, match-viewer while
// HTTP is still chosen, the other protocol's port, S3OriginConfig (OAI)
export function originFromForm(input: OriginForm, region: string, current?: Origin): Origin {
  if (current && originTypeOf(current) !== input.type) throw new Error(ORIGIN_TYPE_LOCKED);
  const base = { Id: input.id, OriginPath: input.path };

  if (input.type === ORIGIN_TYPES.s3) {
    const currentDomain = current?.DomainName;
    const sameBucket = currentDomain && bucketOfOriginDomain(currentDomain) === input.bucket;
    return {
      ...base,
      DomainName: sameBucket ? currentDomain : s3OriginDomain(input.bucket, region),
      ...(current ? {} : { S3OriginConfig: { OriginAccessIdentity: "" } }),
    };
  }

  const config = current?.CustomOriginConfig;
  const currentPolicy = config?.OriginProtocolPolicy;
  const keepPolicy = currentPolicy && current && protocolOf(current) === input.protocol;
  const https = input.protocol === ORIGIN_PROTOCOLS.https;
  const port = Number(input.port);

  return {
    ...base,
    DomainName: input.domain,
    CustomOriginConfig: {
      OriginProtocolPolicy: keepPolicy ? currentPolicy : input.protocol,
      HTTPPort: https ? (config?.HTTPPort ?? ORIGIN_PORTS[ORIGIN_PROTOCOLS.http]) : port,
      HTTPSPort: https ? port : (config?.HTTPSPort ?? ORIGIN_PORTS[ORIGIN_PROTOCOLS.https]),
    },
  };
}

export function withoutOrigin(config: DistributionConfig, id: string): DistributionConfig {
  const origins = originsOf(config);
  if (!origins.some((origin) => origin.Id === id)) throw missing("Origin", id);
  const usedBy = usedByText(behaviorsUsing(config, id));
  if (usedBy) throw new Error(usedBy);
  return { ...config, Origins: listOf(origins.filter((origin) => origin.Id !== id)) };
}

const S3_ORIGIN_POLICIES = { CachePolicyId: MANAGED_CACHING_OPTIMIZED_ID };
const CUSTOM_ORIGIN_POLICIES = {
  CachePolicyId: MANAGED_CACHING_DISABLED_ID,
  OriginRequestPolicyId: MANAGED_ALL_VIEWER_EXCEPT_HOST_HEADER_ID,
};

function policiesFor(config: DistributionConfig, originId: string) {
  const origin = originsOf(config).find((candidate) => candidate.Id === originId);
  return origin && originTypeOf(origin) === ORIGIN_TYPES.custom
    ? CUSTOM_ORIGIN_POLICIES
    : S3_ORIGIN_POLICIES;
}

interface BehaviorChange {
  originalPath?: string;
  path: string;
  originId: string;
}

// Editing changes only path and origin; policies and functions stay as set
export function withBehavior(
  config: DistributionConfig,
  { originalPath, path, originId }: BehaviorChange,
): DistributionConfig {
  if (!originsOf(config).some((origin) => origin.Id === originId))
    throw missing("Origin", originId);
  if (originalPath === DEFAULT_BEHAVIOR_PATH) {
    const fallback: DefaultCacheBehavior = config.DefaultCacheBehavior ?? {
      TargetOriginId: originId,
      ViewerProtocolPolicy: VIEWER_PROTOCOL_POLICY,
    };
    return { ...config, DefaultCacheBehavior: { ...fallback, TargetOriginId: originId } };
  }

  const behaviors = extraBehaviorsOf(config);
  if (!originalPath) {
    const added: CacheBehavior = {
      PathPattern: path,
      TargetOriginId: originId,
      ViewerProtocolPolicy: VIEWER_PROTOCOL_POLICY,
      ...policiesFor(config, originId),
    };
    return { ...config, CacheBehaviors: listOf([...behaviors, added]) };
  }

  const index = behaviors.findIndex((behavior) => behavior.PathPattern === originalPath);
  if (index < 0) throw missing("Behavior", originalPath);
  const edited = { ...behaviors[index], PathPattern: path, TargetOriginId: originId };
  return { ...config, CacheBehaviors: listOf(behaviors.with(index, edited)) };
}

export function withoutBehavior(config: DistributionConfig, path: string): DistributionConfig {
  if (path === DEFAULT_BEHAVIOR_PATH) throw new Error(DEFAULT_BEHAVIOR_LOCKED);
  const behaviors = extraBehaviorsOf(config);
  if (!behaviors.some((behavior) => behavior.PathPattern === path)) throw missing("Behavior", path);
  return {
    ...config,
    CacheBehaviors: listOf(behaviors.filter((behavior) => behavior.PathPattern !== path)),
  };
}

// Floci matches behaviors in order like AWS; the default is always last, so it can't move
export function moveBehavior(
  config: DistributionConfig,
  path: string,
  offset: -1 | 1,
): DistributionConfig {
  if (path === DEFAULT_BEHAVIOR_PATH) throw new Error(DEFAULT_BEHAVIOR_LAST);
  const behaviors = extraBehaviorsOf(config);
  const index = behaviors.findIndex((behavior) => behavior.PathPattern === path);
  if (index < 0) throw missing("Behavior", path);
  if (index + offset < 0) throw new Error(alreadyFirst(path));
  if (index + offset >= behaviors.length) throw new Error(alreadyLast(path));
  return { ...config, CacheBehaviors: listOf(moveAt(behaviors, index, offset)) };
}

export const otherOriginIds = (config: DistributionConfig, id?: string) =>
  originsOf(config).flatMap(({ Id }) => (Id && Id !== id ? [Id] : []));

export const otherBehaviorPaths = (config: DistributionConfig, path?: string) =>
  behaviorsOf(config).flatMap(({ PathPattern }) =>
    PathPattern && PathPattern !== DEFAULT_BEHAVIOR_PATH && PathPattern !== path
      ? [PathPattern]
      : [],
  );

export const firstOriginId = (config: DistributionConfig) => originsOf(config)[0]?.Id ?? "";

export function originFormOf(origin: Origin): OriginForm {
  const protocol = protocolOf(origin);
  return {
    type: originTypeOf(origin),
    bucket: bucketOfOriginDomain(origin.DomainName ?? "") ?? "",
    domain: origin.DomainName ?? "",
    protocol,
    port: String(portOf(origin, protocol)),
    path: origin.OriginPath ?? "",
    id: origin.Id ?? "",
  };
}

export const settingsFormOf = (config: DistributionConfig): DistributionSettings => ({
  description: config.Comment ?? "",
  defaultRootObject: config.DefaultRootObject ?? "",
  spa: isSpa(config),
});

/** Like the AWS console, a new origin is named after its domain. */
export const defaultOriginId = (
  { type, bucket, domain }: Pick<OriginForm, "type" | "bucket" | "domain">,
  region: string,
) => (type === ORIGIN_TYPES.s3 ? (bucket ? s3OriginDomain(bucket, region) : "") : domain);

/** A new protocol sent without a port takes that protocol's port, as the form does while the port is untouched. */
export function withProtocolPort(form: OriginForm, sent: Partial<OriginForm>): OriginForm {
  const next = { ...form, ...sent };
  const keepsPort = sent.port !== undefined || next.protocol === form.protocol;

  return keepsPort ? next : { ...next, port: String(ORIGIN_PORTS[next.protocol]) };
}

export const hasFunctions = (behavior: CacheBehavior) =>
  Boolean(behavior.FunctionAssociations?.Quantity || behavior.LambdaFunctionAssociations?.Quantity);

const policyName = (names: Map<string, string> | undefined, id?: string) =>
  id ? (names?.get(id) ?? id) : undefined;

export const behaviorPolicyNames = (behavior: CacheBehavior, names?: PolicyNames) => ({
  cachePolicy: behavior.ForwardedValues
    ? LEGACY_CACHE
    : policyName(names?.cache, behavior.CachePolicyId),
  originRequestPolicy: policyName(names?.originRequest, behavior.OriginRequestPolicyId),
  responseHeadersPolicy: policyName(names?.responseHeaders, behavior.ResponseHeadersPolicyId),
});

export const withEnabled = (config: DistributionConfig, enabled: boolean): DistributionConfig => ({
  ...config,
  Enabled: enabled,
});

interface NewDistribution extends DistributionSettings {
  bucket: string;
  region: string;
}

// S3 origin in the form CDK uses (RegionalDomainName); Id = domain, like the AWS console
export function newDistributionConfig({
  bucket,
  region,
  ...settings
}: NewDistribution): DistributionConfig {
  const domain = s3OriginDomain(bucket, region);
  const base: DistributionConfig = {
    CallerReference: crypto.randomUUID(),
    Comment: settings.description,
    Enabled: true,
    Origins: listOf([
      {
        Id: domain,
        DomainName: domain,
        OriginPath: "",
        S3OriginConfig: { OriginAccessIdentity: "" },
      },
    ]),
    DefaultCacheBehavior: {
      TargetOriginId: domain,
      ViewerProtocolPolicy: VIEWER_PROTOCOL_POLICY,
      CachePolicyId: MANAGED_CACHING_OPTIMIZED_ID,
    },
  };
  return withSettings(base, settings);
}
