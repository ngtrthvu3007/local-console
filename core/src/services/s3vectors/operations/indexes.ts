import {
  CreateIndexCommand,
  DeleteIndexCommand,
  GetIndexCommand,
  paginateListIndexes,
  type S3VectorsClient,
} from "@aws-sdk/client-s3vectors";
import { orEmptyWhenNotFound } from "#shared/aws/errors.ts";
import { collectPages } from "#shared/aws/pagination.ts";
import { runEach } from "#shared/utils/bulk.ts";
import { VECTOR_DATA_TYPE } from "#services/s3vectors/constants.ts";
import type { NewIndex } from "#services/s3vectors/schemas.ts";

export interface IndexRef {
  bucket: string;
  index: string;
}

export const awsIndexRef = ({ bucket, index }: IndexRef) => ({
  vectorBucketName: bucket,
  indexName: index,
});

export const listIndexes = (s3vectors: S3VectorsClient, bucket: string) =>
  collectPages(
    paginateListIndexes({ client: s3vectors }, { vectorBucketName: bucket }),
    (page) => page.indexes,
  );

export const getIndex = (s3vectors: S3VectorsClient, ref: IndexRef) =>
  orEmptyWhenNotFound(
    async () => (await s3vectors.send(new GetIndexCommand(awsIndexRef(ref)))).index ?? null,
    null,
  );

export const createIndex = (
  s3vectors: S3VectorsClient,
  bucket: string,
  { name, dimension, distanceMetric, nonFilterableKeys }: NewIndex,
) =>
  s3vectors.send(
    new CreateIndexCommand({
      ...awsIndexRef({ bucket, index: name }),
      dataType: VECTOR_DATA_TYPE,
      dimension,
      distanceMetric,
      ...(nonFilterableKeys.length && {
        metadataConfiguration: { nonFilterableMetadataKeys: nonFilterableKeys },
      }),
    }),
  );

export const deleteIndex = (s3vectors: S3VectorsClient, ref: IndexRef) =>
  s3vectors.send(new DeleteIndexCommand(awsIndexRef(ref)));

export const deleteIndexes = (
  s3vectors: S3VectorsClient,
  bucket: string,
  indexes: readonly string[],
) => runEach(indexes, String, (index) => deleteIndex(s3vectors, { bucket, index }));
