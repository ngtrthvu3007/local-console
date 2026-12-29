import { s3vectorsRoutes } from "@localconsole/core/s3vectors";

export const s3vectorsBaseCrumbs = [
  { text: "Amazon S3 Vectors", href: s3vectorsRoutes.buckets },
  { text: "Vector buckets", href: s3vectorsRoutes.buckets },
];

export const vectorBucketCrumbs = (bucket: string) => [
  ...s3vectorsBaseCrumbs,
  { text: bucket, href: s3vectorsRoutes.bucket(bucket) },
];
