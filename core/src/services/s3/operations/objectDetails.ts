import {
  CopyObjectCommand,
  GetObjectCommand,
  GetObjectTaggingCommand,
  HeadObjectCommand,
  ListObjectVersionsCommand,
  PutObjectCommand,
  PutObjectTaggingCommand,
  type DeleteMarkerEntry,
  type ObjectVersion,
  type S3Client,
  type HeadObjectOutput,
} from "@aws-sdk/client-s3";
import { isBadRequestError, isNotFoundError, undefinedWhenMissing } from "#shared/aws/errors.ts";
import type { KeyValue } from "#shared/types/keyValue.ts";
import { SSE_KMS_ALGORITHM } from "#services/s3/constants.ts";
import { copySource, fromS3TagSet, toS3TagSet } from "#services/s3/helpers.ts";

export type VersionEntry = (ObjectVersion | DeleteMarkerEntry) & {
  isDeleteMarker: boolean;
  Size?: number;
};

export interface ObjectTagsInput {
  key: string;
  tags: KeyValue[];
}

export interface MetadataInput {
  key: string;
  contentType: string;
  metadata: Record<string, string>;
}

export interface VersionReference {
  key: string;
  versionId: string;
}

export interface PutObjectInput {
  key: string;
  body: Uint8Array;
  contentType?: string;
  kmsKeyId?: string;
}

export const headObject = (s3: S3Client, bucket: string, key: string, versionId?: string) =>
  s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key, VersionId: versionId }));

export async function getObjectText(s3: S3Client, bucket: string, key: string) {
  const response = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  return response.Body!.transformToString();
}

export async function getObjectBytes(
  s3: S3Client,
  bucket: string,
  key: string,
  versionId?: string,
) {
  const response = await s3.send(
    new GetObjectCommand({ Bucket: bucket, Key: key, VersionId: versionId }),
  );
  return response.Body!.transformToByteArray();
}

export const putObject = (
  s3: S3Client,
  bucket: string,
  { key, body, contentType, kmsKeyId }: PutObjectInput,
) =>
  s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
      ...(kmsKeyId === undefined
        ? {}
        : { ServerSideEncryption: SSE_KMS_ALGORITHM, SSEKMSKeyId: kmsKeyId || undefined }),
    }),
  );

const newestFirst = (left: VersionEntry, right: VersionEntry) =>
  (right.LastModified?.getTime() ?? 0) - (left.LastModified?.getTime() ?? 0);

/** The Prefix filter also matches longer keys (notes.txt matches notes.txt.bak), so entries are filtered by exact key. */
export async function getObjectHistory(
  s3: S3Client,
  bucket: string,
  key: string,
): Promise<VersionEntry[]> {
  const page = await s3.send(new ListObjectVersionsCommand({ Bucket: bucket, Prefix: key }));
  const versions = (page.Versions ?? []).map((version) => ({ ...version, isDeleteMarker: false }));
  const markers = (page.DeleteMarkers ?? []).map((marker) => ({ ...marker, isDeleteMarker: true }));

  return [...versions, ...markers].filter((entry) => entry.Key === key).sort(newestFirst);
}

export const getObjectTags = async (s3: S3Client, bucket: string, key: string) =>
  fromS3TagSet((await s3.send(new GetObjectTaggingCommand({ Bucket: bucket, Key: key }))).TagSet);

export const putObjectTags = (s3: S3Client, bucket: string, { key, tags }: ObjectTagsInput) =>
  s3.send(
    new PutObjectTaggingCommand({
      Bucket: bucket,
      Key: key,
      Tagging: { TagSet: toS3TagSet(tags) },
    }),
  );

/** A copy gets the bucket's default encryption and storage class unless the request repeats the object's own. */
export const storageOf = (head: HeadObjectOutput) => ({
  ServerSideEncryption: head.ServerSideEncryption,
  SSEKMSKeyId: head.SSEKMSKeyId,
  StorageClass: head.StorageClass,
});

/** A HEAD error has no message, so a missing object or version is left for the copy to name. */
export async function headForCopy(
  s3: S3Client,
  bucket: string,
  key: string,
  versionId?: string,
): Promise<HeadObjectOutput> {
  const head = await undefinedWhenMissing(
    () => headObject(s3, bucket, key, versionId),
    (error) => isNotFoundError(error) || isBadRequestError(error),
  );
  return head ?? {};
}

/** S3 can't edit metadata in place: copy the object onto itself. REPLACE drops every header the request leaves out. */
export async function editMetadata(
  s3: S3Client,
  bucket: string,
  { key, contentType, metadata }: MetadataInput,
) {
  const head = await headForCopy(s3, bucket, key);

  return s3.send(
    new CopyObjectCommand({
      Bucket: bucket,
      Key: key,
      CopySource: copySource(bucket, key),
      MetadataDirective: "REPLACE",
      ContentType: contentType || undefined,
      Metadata: metadata,
      CacheControl: head.CacheControl,
      ContentDisposition: head.ContentDisposition,
      ContentEncoding: head.ContentEncoding,
      ContentLanguage: head.ContentLanguage,
      Expires: head.Expires,
      WebsiteRedirectLocation: head.WebsiteRedirectLocation,
      ...storageOf(head),
    }),
  );
}

export async function restoreVersion(
  s3: S3Client,
  bucket: string,
  { key, versionId }: VersionReference,
) {
  const head = await headForCopy(s3, bucket, key, versionId);

  return s3.send(
    new CopyObjectCommand({
      Bucket: bucket,
      Key: key,
      CopySource: copySource(bucket, key, versionId),
      ...storageOf(head),
    }),
  );
}
