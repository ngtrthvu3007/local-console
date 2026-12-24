import { fillPath, servicePath, TAB_PARAM, withQuery } from "#shared/utils/paths.ts";

export const S3_SERVICE_ID = "s3";

export const BUCKET_TABS = {
  objects: "objects",
  properties: "properties",
  permissions: "permissions",
} as const;
export type BucketTab = (typeof BUCKET_TABS)[keyof typeof BUCKET_TABS];

export const SEARCH_PARAMS = { prefix: "prefix", key: "key", name: "name" } as const;

export const S3_ROUTE_PATTERNS = {
  buckets: "buckets",
  createBucket: "buckets/create",
  bucket: "buckets/:bucket",
  upload: "buckets/:bucket/upload",
  object: "buckets/:bucket/object",
} as const;

const fullPath = servicePath(S3_SERVICE_ID);
const bucketPath = (pattern: string, bucket: string) => fillPath(fullPath(pattern), { bucket });

export const s3Routes = {
  buckets: fullPath(S3_ROUTE_PATTERNS.buckets),
  createBucket: fullPath(S3_ROUTE_PATTERNS.createBucket),
  createBucketNamed: (name: string) =>
    withQuery(fullPath(S3_ROUTE_PATTERNS.createBucket), { [SEARCH_PARAMS.name]: name }),
  bucket: (bucket: string, options: { tab?: BucketTab; prefix?: string } = {}) =>
    withQuery(bucketPath(S3_ROUTE_PATTERNS.bucket, bucket), {
      [TAB_PARAM]: options.tab,
      [SEARCH_PARAMS.prefix]: options.prefix,
    }),
  upload: (bucket: string, prefix?: string) =>
    withQuery(bucketPath(S3_ROUTE_PATTERNS.upload, bucket), { [SEARCH_PARAMS.prefix]: prefix }),
  object: (bucket: string, key: string) =>
    withQuery(bucketPath(S3_ROUTE_PATTERNS.object, bucket), { [SEARCH_PARAMS.key]: key }),
};
