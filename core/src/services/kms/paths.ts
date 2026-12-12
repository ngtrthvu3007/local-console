import { servicePath, withQuery } from "#shared/utils/paths.ts";

export const KMS_SERVICE_ID = "kms";

export const KEY_TABS = {
  details: "details",
  aliases: "aliases",
  policy: "policy",
  tryIt: "try-it",
} as const;

// Key goes in the query string because aliases contain "/"
export const SEARCH_PARAMS = { key: "key", tab: "tab" } as const;

export const KMS_ROUTE_PATTERNS = {
  keys: "keys",
  awsKeys: "aws-keys",
  createKey: "keys/create",
  key: "keys/detail",
} as const;

const fullPath = servicePath(KMS_SERVICE_ID);

export const kmsRoutes = {
  keys: fullPath(KMS_ROUTE_PATTERNS.keys),
  awsKeys: fullPath(KMS_ROUTE_PATTERNS.awsKeys),
  createKey: fullPath(KMS_ROUTE_PATTERNS.createKey),
  // key: ID, key ARN, alias name or alias ARN; DescribeKey resolves any of them
  key: (key: string, tab?: string) =>
    withQuery(fullPath(KMS_ROUTE_PATTERNS.key), {
      [SEARCH_PARAMS.key]: key,
      [SEARCH_PARAMS.tab]: tab === KEY_TABS.details ? undefined : tab,
    }),
};
