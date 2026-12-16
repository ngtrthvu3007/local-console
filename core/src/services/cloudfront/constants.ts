import { FLOCI_HOSTNAME } from "#shared/constants.ts";

// Managed cache policy with the same fixed ID on AWS and Floci; CDK and the AWS console default to it
export const MANAGED_CACHING_OPTIMIZED_ID = "658327ea-f89d-4fab-a63d-7e88639e58f6";
export const MANAGED_CACHING_DISABLED_ID = "4135ea2d-6df8-44a3-9df3-4b5a84be39ad";
export const MANAGED_ALL_VIEWER_EXCEPT_HOST_HEADER_ID = "b689b0a8-53d0-40ab-baf2-68738e2966ac";
// Floci doesn't apply the viewer protocol policy; use the least restrictive default so local http URLs work
export const VIEWER_PROTOCOL_POLICY = "allow-all";
export const DEFAULT_ROOT_OBJECT = "index.html";

// SPA: S3 returns 403 / 404 for client routes; CloudFront serves the root object with 200 instead
export const SPA_ERROR_CODES = [403, 404];
export const SPA_RESPONSE_CODE = "200";

export const ORIGIN_TYPES = { s3: "s3", custom: "custom" } as const;
export type OriginType = (typeof ORIGIN_TYPES)[keyof typeof ORIGIN_TYPES];

export const ORIGIN_PROTOCOLS = { http: "http-only", https: "https-only" } as const;
export type OriginProtocol = (typeof ORIGIN_PROTOCOLS)[keyof typeof ORIGIN_PROTOCOLS];
export const ORIGIN_PORTS: Record<OriginProtocol, number> = { "http-only": 80, "https-only": 443 };
export const ORIGIN_PROTOCOL_LABELS: Record<OriginProtocol, string> = {
  "http-only": "HTTP only",
  "https-only": "HTTPS only",
};
export const PORT_RANGE = { min: 1, max: 65535 } as const;

export const DEFAULT_BEHAVIOR_PATH = "*";
export const DEFAULT_BEHAVIOR_LABEL = "Default (*)";

export const DEFAULT_INVALIDATION_PATH = "/*";
export const INVALIDATION_COMPLETED = "Completed";

// Floci serves a distribution on host <id>.cloudfront.<anything>
export const LOCAL_HOST_SUFFIX = `cloudfront.${FLOCI_HOSTNAME}`;

export const CREATE_DISTRIBUTION_DEFAULTS = {
  defaultRootObject: DEFAULT_ROOT_OBJECT,
  spa: false,
  description: "",
};

export const SPA_TEXT = "Single-page app";
export const SPA_DESCRIPTION =
  "Serve the default root object with 200 for 403 and 404, so client-side routes load.";
/** Floci blocks private hosts unless allowed, and S3 website endpoints go out to real AWS. */
export const DOMAIN_DESCRIPTION =
  "An app on your machine: use host.docker.internal, and start Floci with FLOCI_SERVICES_CLOUDFRONT_ALLOWED_PRIVATE_ORIGIN_HOSTS=host.docker.internal. For buckets in Floci, choose S3 bucket: a custom origin is fetched as is.";
export const DISABLED_URL_NOTE = "The local URL answers 404 until you enable it again.";
export const LOCAL_URL_NOTE =
  "URL for your app, on your machine. Works from your machine (browser, curl, your app). Containers in compose can't reach it: the name points at 127.0.0.1.";
export const BEHAVIOR_ORDER_NOTE =
  "Floci matches behaviors in order, like CloudFront: put specific paths first.";
export const NO_CACHE_NOTE =
  "Floci doesn't cache; cache policies only choose the headers, cookies and query strings sent to a custom origin.";
export const FUNCTIONS_NOTE =
  "Floci doesn't run CloudFront Functions or Lambda@Edge attached to these behaviors.";
export const INVALIDATION_NOTE =
  "Floci doesn't cache, so files are always fresh; invalidations complete at once.";
export const LEGACY_CACHE = "Legacy cache settings";

export const ORIGIN_TYPE_LOCKED = "The origin type can't change. Create a new origin instead.";
export const DEFAULT_BEHAVIOR_LOCKED = "The default behavior can't be deleted.";
export const DEFAULT_BEHAVIOR_LAST = "The default behavior is always last.";
export const alreadyFirst = (path: string) => `${path} is already first.`;
export const alreadyLast = (path: string) => `${path} is already last.`;
