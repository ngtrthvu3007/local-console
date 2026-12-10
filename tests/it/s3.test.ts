import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  CreateBucketCommand,
  DeleteBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { TEST_CREDENTIALS, consoleConfig, uniqueName, viaConsole } from "./helpers.ts";

const bucket = uniqueName("bucket");
const otherRegionBucket = uniqueName("bucket");
const OTHER_REGION = "us-west-2";
// Non-ASCII key with spaces: the proxy must pass it through untouched
const key = "uploads/ảnh mới 1.txt";
const content = "xin chào";

let s3: S3Client;
let publicS3: S3Client;
let otherRegionS3: S3Client;

beforeAll(async () => {
  const config = await consoleConfig();
  // Same as the web's useS3: go through the proxy, but sign URLs for Floci's public address
  const shared = {
    forcePathStyle: true,
    followRegionRedirects: true,
    requestChecksumCalculation: "WHEN_REQUIRED" as const,
    responseChecksumValidation: "WHEN_REQUIRED" as const,
  };
  s3 = new S3Client({ ...viaConsole(config.region), ...shared });
  otherRegionS3 = new S3Client({ ...viaConsole(OTHER_REGION), forcePathStyle: true });
  publicS3 = new S3Client({
    ...shared,
    region: config.region,
    credentials: TEST_CREDENTIALS,
    endpoint: config.flociPublicUrl,
  });
  await s3.send(new CreateBucketCommand({ Bucket: bucket }));
});

afterAll(async () => {
  await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key })).catch(() => undefined);
  await s3.send(new DeleteBucketCommand({ Bucket: bucket })).catch(() => undefined);
  await otherRegionS3
    .send(new DeleteObjectCommand({ Bucket: otherRegionBucket, Key: key }))
    .catch(() => undefined);
  await otherRegionS3
    .send(new DeleteBucketCommand({ Bucket: otherRegionBucket }))
    .catch(() => undefined);
});

describe("S3 through the console proxy", () => {
  it("uploads, lists and downloads an object with a Vietnamese key", async () => {
    await s3.send(
      new PutObjectCommand({ Bucket: bucket, Key: key, Body: content, ContentType: "text/plain" }),
    );
    const listing = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: "uploads/" }));
    expect(listing.Contents?.map((object) => object.Key)).toEqual([key]);
    const object = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    expect(await object.Body?.transformToString()).toBe(content);
  });

  it("signs a URL that works directly against Floci's public address", async () => {
    const url = await getSignedUrl(publicS3, new GetObjectCommand({ Bucket: bucket, Key: key }));
    const response = await fetch(url);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe(content);
  });

  it("opens a bucket created in another region", async () => {
    await otherRegionS3.send(
      new CreateBucketCommand({
        Bucket: otherRegionBucket,
        CreateBucketConfiguration: { LocationConstraint: OTHER_REGION },
      }),
    );

    await s3.send(new PutObjectCommand({ Bucket: otherRegionBucket, Key: key, Body: content }));
    const listing = await s3.send(new ListObjectsV2Command({ Bucket: otherRegionBucket }));
    expect(listing.Contents?.map((object) => object.Key)).toEqual([key]);
    const object = await s3.send(new GetObjectCommand({ Bucket: otherRegionBucket, Key: key }));
    expect(await object.Body?.transformToString()).toBe(content);

    const url = await getSignedUrl(
      publicS3,
      new GetObjectCommand({ Bucket: otherRegionBucket, Key: key }),
    );
    expect(await (await fetch(url)).text()).toBe(content);
  });
});
