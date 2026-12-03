import { fillPath, servicePath, withQuery } from "#shared/utils/paths.ts";

export const CLOUDFRONT_SERVICE_ID = "cloudfront";

export const DISTRIBUTION_TABS = {
  general: "general",
  origins: "origins",
  behaviors: "behaviors",
  invalidations: "invalidations",
} as const;

export const SEARCH_PARAMS = { bucket: "bucket" } as const;

export const CLOUDFRONT_ROUTE_PATTERNS = {
  distributions: "distributions",
  createDistribution: "distributions/create",
  distribution: "distributions/:distributionId",
} as const;

const fullPath = servicePath(CLOUDFRONT_SERVICE_ID);

export const cloudfrontRoutes = {
  distributions: fullPath(CLOUDFRONT_ROUTE_PATTERNS.distributions),
  createDistribution: (bucket?: string) =>
    withQuery(fullPath(CLOUDFRONT_ROUTE_PATTERNS.createDistribution), {
      [SEARCH_PARAMS.bucket]: bucket,
    }),
  distribution: (distributionId: string) =>
    fillPath(fullPath(CLOUDFRONT_ROUTE_PATTERNS.distribution), { distributionId }),
};
