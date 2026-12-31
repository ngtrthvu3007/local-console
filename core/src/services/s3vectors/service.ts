import type { S3VectorsClient } from "@aws-sdk/client-s3vectors";
import { bindClient } from "#shared/utils/bindClient.ts";
import {
  createBucket,
  deleteBucket,
  deleteBucketsWithIndexes,
  getBucket,
  listBuckets,
} from "./operations/buckets.ts";
import {
  createIndex,
  deleteIndex,
  deleteIndexes,
  getIndex,
  listIndexes,
} from "./operations/indexes.ts";
import { deleteVectors, findSimilar, getVector, listVectors } from "./operations/vectors.ts";

export const createS3VectorsService = (s3vectors: S3VectorsClient) =>
  bindClient(s3vectors, {
    listBuckets,
    getBucket,
    createBucket,
    deleteBucket,
    deleteBucketsWithIndexes,
    listIndexes,
    getIndex,
    createIndex,
    deleteIndex,
    deleteIndexes,
    listVectors,
    getVector,
    findSimilar,
    deleteVectors,
  });
