import {
  CreateVectorBucketCommand,
  DeleteVectorBucketCommand,
  GetVectorBucketCommand,
  paginateListVectorBuckets,
  type S3VectorsClient,
} from "@aws-sdk/client-s3vectors";
import { orEmptyWhenNotFound } from "#shared/aws/errors.ts";
import { collectPages } from "#shared/aws/pagination.ts";
import { runEach } from "#shared/utils/bulk.ts";
import { deleteIndex, listIndexes } from "./indexes.ts";

export const listBuckets = (s3vectors: S3VectorsClient) =>
  collectPages(paginateListVectorBuckets({ client: s3vectors }, {}), (page) => page.vectorBuckets);

export const getBucket = (s3vectors: S3VectorsClient, bucket: string) =>
  orEmptyWhenNotFound(
    async () =>
      (await s3vectors.send(new GetVectorBucketCommand({ vectorBucketName: bucket })))
        .vectorBucket ?? null,
    null,
  );

export const createBucket = (s3vectors: S3VectorsClient, bucket: string) =>
  s3vectors.send(new CreateVectorBucketCommand({ vectorBucketName: bucket }));

export const deleteBucket = (s3vectors: S3VectorsClient, bucket: string) =>
  s3vectors.send(new DeleteVectorBucketCommand({ vectorBucketName: bucket }));

// AWS refuses to delete a bucket that still has indexes
export const deleteBucketsWithIndexes = (s3vectors: S3VectorsClient, buckets: readonly string[]) =>
  runEach(buckets, String, async (bucket) => {
    for (const { indexName = "" } of await listIndexes(s3vectors, bucket))
      await deleteIndex(s3vectors, { bucket, index: indexName });
    await deleteBucket(s3vectors, bucket);
  });
