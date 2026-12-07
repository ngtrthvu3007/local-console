import type { S3Client } from "@aws-sdk/client-s3";
import { bindClient } from "#shared/utils/bindClient.ts";
import {
  bucketHasObjects,
  bucketTotals,
  createBucket,
  deleteBucket,
  headBucket,
  listBuckets,
  type CreateBucketInput,
} from "./operations/buckets.ts";
import {
  editMetadata,
  getObjectBytes,
  getObjectHistory,
  getObjectTags,
  getObjectText,
  headObject,
  putObject,
  putObjectTags,
  restoreVersion,
} from "./operations/objectDetails.ts";
import {
  createFolder,
  deleteAllVersions,
  deleteObjectRows,
  listObjectRows,
  listVersionRows,
  transferObjects,
} from "./operations/objects.ts";
import { presign, type PresignOptions } from "./operations/presign.ts";
import {
  abortMultipartUploads,
  getBucketCors,
  getBucketEncryption,
  getBucketNotifications,
  getBucketPolicy,
  getBucketRegion,
  getBucketTags,
  getLifecycleRules,
  getVersioning,
  listMultipartUploads,
  saveBucketCors,
  saveBucketNotifications,
  saveBucketPolicy,
  saveBucketTags,
  saveLifecycleRules,
  setVersioning,
} from "./operations/settings.ts";

interface S3Deps {
  /** Signs URLs for FLOCI_PUBLIC_URL so browsers / apps call Floci directly. */
  signer: S3Client;
  region: string;
}

export const createS3Service = (s3: S3Client, { signer, region }: S3Deps) => ({
  ...bindClient(s3, {
    listBuckets,
    headBucket,
    bucketHasObjects,
    emptyBucket: deleteAllVersions,
    deleteBucket,
    bucketTotals,

    getBucketRegion,
    getBucketEncryption,
    getVersioning,
    setVersioning,
    getBucketTags,
    saveBucketTags,
    getBucketPolicy,
    saveBucketPolicy,
    getBucketCors,
    saveBucketCors,
    getLifecycleRules,
    saveLifecycleRules,
    getBucketNotifications,
    saveBucketNotifications,
    listMultipartUploads,
    abortMultipartUploads,

    listObjectRows,
    listVersionRows,
    createFolder,
    deleteObjectRows,
    transferObjects,

    headObject,
    getObjectBytes,
    getObjectText,
    putObject,
    getObjectHistory,
    getObjectTags,
    putObjectTags,
    editMetadata,
    restoreVersion,
  }),
  createBucket: (input: CreateBucketInput) => createBucket(s3, region, input),
  presign: (options: PresignOptions) => presign(signer, options),
});

export type S3Service = ReturnType<typeof createS3Service>;
