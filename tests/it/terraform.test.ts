import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  CreateBucketCommand,
  DeleteBucketCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
  ListBucketsCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import {
  LOCK_KEY_SUFFIX,
  NOT_LOCKED_MESSAGE,
  STATE_KEY_SUFFIX,
  createTerraformService,
  lockChangedMessage,
  parseLock,
  type TerraformService,
} from "@localconsole/core/terraform";
import { indexKey } from "@localconsole/core/cloudformation";
import { S3_CLIENT_OPTIONS } from "@localconsole/core/s3";
import { consoleConfig, uniqueName, viaConsole } from "./helpers.ts";

const FIXTURES_URL = new URL("../../core/test/services/terraform/fixtures/", import.meta.url);
const fixture = (name: string) => readFileSync(new URL(name, FIXTURES_URL), "utf8");

const STATE = fixture("terraform-1.17.2-state.json");
const LOCK = fixture("terraform-1.17.2-lock.json");
const FRESH_LOCK = fixture("opentofu-1.13.11-lock-no-state.json");
const ENCRYPTED = fixture("opentofu-1.13.11-encrypted-state.json");
const SECRET_VALUE = "s3cr3t-value";
const LOCK_ID = parseLock(LOCK).id;
const OTHER_REGION = "eu-west-1";

const APP_KEY = `app/terraform${STATE_KEY_SUFFIX}`;
const FRESH_KEY = `fresh/terraform${STATE_KEY_SUFFIX}`;
const ENCRYPTED_KEY = `enc/terraform${STATE_KEY_SUFFIX}`;
const WORKSPACE_KEY = `env:/staging/app/terraform${STATE_KEY_SUFFIX}`;
const NOTES_KEY = "notes.json";

const bucket = uniqueName("tf");
const otherRegionBucket = uniqueName("tf");
const objects: [string, string][] = [
  [APP_KEY, STATE],
  [`${APP_KEY}${LOCK_KEY_SUFFIX}`, LOCK],
  [`${FRESH_KEY}${LOCK_KEY_SUFFIX}`, FRESH_LOCK],
  [ENCRYPTED_KEY, ENCRYPTED],
  [WORKSPACE_KEY, STATE],
  [NOTES_KEY, "{}"],
];

let s3: S3Client;
let otherRegionS3: S3Client;
let terraform: TerraformService;

let region: string;

const byKey = (left: { key: string }, right: { key: string }) => left.key.localeCompare(right.key);

const exists = (key: string) =>
  s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key })).then(
    () => true,
    () => false,
  );

describe("terraform", () => {
  beforeAll(async () => {
    ({ region } = await consoleConfig());
    s3 = new S3Client({ ...viaConsole(region), ...S3_CLIENT_OPTIONS });
    otherRegionS3 = new S3Client({ ...viaConsole(OTHER_REGION), ...S3_CLIENT_OPTIONS });
    terraform = createTerraformService(s3);
    await s3.send(new CreateBucketCommand({ Bucket: bucket }));
    for (const [Key, Body] of objects) {
      await s3.send(new PutObjectCommand({ Bucket: bucket, Key, Body }));
    }
    await otherRegionS3.send(
      new CreateBucketCommand({
        Bucket: otherRegionBucket,
        CreateBucketConfiguration: { LocationConstraint: OTHER_REGION },
      }),
    );
    await otherRegionS3.send(
      new PutObjectCommand({ Bucket: otherRegionBucket, Key: APP_KEY, Body: STATE }),
    );
  });

  afterAll(async () => {
    for (const [Key] of objects) {
      await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key })).catch(() => undefined);
    }
    await s3.send(new DeleteBucketCommand({ Bucket: bucket })).catch(() => undefined);
    await otherRegionS3
      .send(new DeleteObjectCommand({ Bucket: otherRegionBucket, Key: APP_KEY }))
      .catch(() => undefined);
    await otherRegionS3
      .send(new DeleteBucketCommand({ Bucket: otherRegionBucket }))
      .catch(() => undefined);
  });

  it("lists exactly the state keys of the bucket, with lock and no-state rows", async () => {
    const rows = (await terraform.listStates())
      .filter((row) => row.bucket === bucket)
      .map((row) => ({ key: row.key, hasState: row.hasState, lockId: row.lock?.id }));

    expect(rows.sort(byKey)).toEqual(
      [
        { key: APP_KEY, hasState: true, lockId: LOCK_ID },
        { key: FRESH_KEY, hasState: false, lockId: parseLock(FRESH_LOCK).id },
        { key: ENCRYPTED_KEY, hasState: true, lockId: undefined },
        { key: WORKSPACE_KEY, hasState: true, lockId: undefined },
      ].sort(byKey),
    );
  });

  it("lists a bucket created in another region", async () => {
    expect(region).not.toBe(OTHER_REGION);
    const buckets = await s3.send(new ListBucketsCommand({}));
    expect(buckets.Buckets?.some((entry) => entry.Name === otherRegionBucket)).toBe(true);

    const rows = await terraform.listStates();

    expect(rows.some((row) => row.bucket === otherRegionBucket && row.key === APP_KEY)).toBe(true);
  });

  it("indexes managed resources by CloudFormation key, for the state's region only", async () => {
    const index = await terraform.loadIndex("ap-southeast-1");
    const queue = index.get(
      indexKey("AWS::SQS::Queue", "http://localhost:4566/000000000000/lc-e2e-tf-q-default"),
    );
    expect(queue?.map((e) => e.stateKey)).toEqual(expect.arrayContaining([APP_KEY, WORKSPACE_KEY]));
    expect(queue?.[0].address).toMatch(/aws_sqs_queue\.this$/);
    expect(
      (await terraform.loadIndex(OTHER_REGION)).get(
        indexKey("AWS::SQS::Queue", "x/000000000000/lc-e2e-tf-q-default"),
      ),
    ).toBeUndefined();
  });

  it("reads resources, data sources and outputs without secret values", async () => {
    const detail = await terraform.getState(bucket, APP_KEY);

    expect(detail.state?.encrypted).toBe(false);
    if (!detail.state || detail.state.encrypted) throw new Error("expected a readable state");
    expect(detail.state.resources.some((resource) => resource.mode === "managed")).toBe(true);
    expect(detail.state.resources.some((resource) => resource.mode === "data")).toBe(true);
    expect(detail.state.outputs).toEqual([
      { name: "account", sensitive: false },
      { name: "password", sensitive: true },
    ]);
    expect(JSON.stringify(detail)).not.toContain(SECRET_VALUE);
  });

  it("force unlock refuses a wrong ID, then removes the lock once", async () => {
    const lockKey = `${APP_KEY}${LOCK_KEY_SUFFIX}`;

    await expect(terraform.forceUnlock(bucket, APP_KEY, `${LOCK_ID}-wrong`)).rejects.toThrow(
      lockChangedMessage(parseLock(LOCK)),
    );
    expect(await exists(lockKey)).toBe(true);

    await terraform.forceUnlock(bucket, APP_KEY, LOCK_ID);
    expect(await exists(lockKey)).toBe(false);

    await expect(terraform.forceUnlock(bucket, APP_KEY, LOCK_ID)).rejects.toThrow(
      NOT_LOCKED_MESSAGE,
    );
  });
});
