import { describe, expect, it } from "vitest";
import {
  bucketTagsSchema,
  corsRulesSchema,
  createBucketSchema,
  metadataSchema,
  notificationSchema,
  objectTagsSchema,
  uploadEncryptionSchema,
} from "#services/s3/schemas.ts";
import { FIFO_NOTIFICATION_MESSAGES, NOTIFICATION_DEFAULTS } from "#services/s3/constants.ts";

// Metadata travels in HTTP headers: non-Latin-1 text (e.g. Vietnamese) makes the browser throw before sending
describe("metadataSchema", () => {
  const parse = (key: string, value: string) =>
    metadataSchema.safeParse({ contentType: "text/plain", entries: [{ key, value }] }).success;

  it("accepts ASCII keys and values", () => {
    expect(parse("owner", "Nguyen Van A")).toBe(true);
  });

  it("rejects non-ASCII values and keys that are not header tokens", () => {
    expect(parse("owner", "Nguyễn Văn A")).toBe(false);
    expect(parse("my key", "x")).toBe(false);
  });
});

describe("createBucketSchema", () => {
  const base = { name: "lc-bucket", versioning: "Disabled", tags: [], tagsValid: true };

  it("defaults to SSE-S3 and takes a KMS key for SSE-KMS", () => {
    const arn = "arn:aws:kms:ap-southeast-1:000000000000:key/k1";
    expect(
      createBucketSchema.parse({ ...base, encryption: "sse-s3", kmsKeyId: "" }).encryption,
    ).toBe("sse-s3");
    expect(
      createBucketSchema.parse({ ...base, encryption: "sse-kms", kmsKeyId: arn }).kmsKeyId,
    ).toBe(arn);
    expect(
      createBucketSchema.safeParse({ ...base, encryption: "sse-kms", kmsKeyId: "k1" }).success,
    ).toBe(false);
  });
});

describe("uploadEncryptionSchema", () => {
  it("uses the bucket default unless a KMS key is chosen", () => {
    expect(
      uploadEncryptionSchema.parse({ encryption: "bucket-default", kmsKeyId: "" }).encryption,
    ).toBe("bucket-default");
    expect(
      uploadEncryptionSchema.safeParse({ encryption: "sse-kms", kmsKeyId: "k1" }).success,
    ).toBe(false);
  });
});

describe("bucketTagsSchema", () => {
  const messages = (tags: unknown) =>
    bucketTagsSchema.safeParse(tags).error?.issues.map((issue) => issue.message);
  it("accepts unique keys", () => expect(messages([{ key: "env", value: "" }])).toBeUndefined());
  it("refuses an empty key, an aws: key and duplicate keys", () => {
    expect(messages([{ key: " ", value: "x" }])).toEqual(["Enter a tag key."]);
    expect(messages([{ key: "aws:stack", value: "x" }])).toEqual([
      "Tag keys can't start with aws:.",
    ]);
    expect(messages([{ key: "AWS:stack", value: "x" }])).toEqual([
      "Tag keys can't start with aws:.",
    ]);
    expect(
      messages([
        { key: "env", value: "a" },
        { key: "env", value: "b" },
      ]),
    ).toEqual(["Tag keys must be unique."]);
  });
  it("refuses long keys, long values and more than 50 tags", () => {
    expect(messages([{ key: "k".repeat(129), value: "" }])).toEqual([
      "Tag keys can have up to 128 characters.",
    ]);
    expect(messages([{ key: "k", value: "v".repeat(257) }])).toEqual([
      "Tag values can have up to 256 characters.",
    ]);
    const many = Array.from({ length: 51 }, (_, i) => ({ key: `k${i}`, value: "" }));
    expect(messages(many)).toEqual(["A bucket can have up to 50 tags."]);
  });
});

describe("objectTagsSchema", () => {
  const tags = (count: number) =>
    Array.from({ length: count }, (_, i) => ({ key: `k${i}`, value: "" }));

  it("allows 10 tags and refuses 11", () => {
    expect(objectTagsSchema.safeParse(tags(10)).success).toBe(true);
    expect(
      objectTagsSchema.safeParse(tags(11)).error?.issues.map((issue) => issue.message),
    ).toEqual(["An object can have up to 10 tags."]);
  });
});

describe("corsRulesSchema", () => {
  const rule = { AllowedMethods: ["GET"], AllowedOrigins: ["*"] };
  const maxAge = '"MaxAgeSeconds" must be a whole number, 0 or more.';
  const messages = (extra: object) =>
    corsRulesSchema.safeParse([{ ...rule, ...extra }]).error?.issues.map((issue) => issue.message);

  it("refuses unknown keys and wrong types", () => {
    expect(messages({ AllowedHeader: ["*"] })).toEqual(['Unrecognized key: "AllowedHeader"']);
    expect(messages({ ExposeHeaders: "ETag" })).toEqual([
      '"ExposeHeaders" must be a list of strings.',
    ]);
    expect(messages({ MaxAgeSeconds: -1 })).toEqual([maxAge]);
    expect(messages({ MaxAgeSeconds: 1.5 })).toEqual([maxAge]);
  });

  it("accepts a rule with every key", () => {
    const full = {
      ID: "a",
      ...rule,
      AllowedHeaders: ["*"],
      ExposeHeaders: ["ETag"],
      MaxAgeSeconds: 0,
    };
    expect(corsRulesSchema.safeParse([full]).success).toBe(true);
  });
});

describe("notificationSchema FIFO targets", () => {
  const arnMessages = (destination: string, arn: string) =>
    notificationSchema([], [])
      .safeParse({ ...NOTIFICATION_DEFAULTS, destination, arn })
      .error?.issues.filter((issue) => issue.path[0] === "arn")
      .map((issue) => issue.message);

  it("refuses FIFO queues and topics", () => {
    expect(arnMessages("sqs", "arn:aws:sqs:us-east-1:000000000000:jobs.fifo")).toEqual([
      FIFO_NOTIFICATION_MESSAGES.sqs,
    ]);
    expect(arnMessages("sns", "arn:aws:sns:us-east-1:000000000000:news.fifo")).toEqual([
      FIFO_NOTIFICATION_MESSAGES.sns,
    ]);
  });

  it("still accepts standard queues and topics", () => {
    expect(arnMessages("sqs", "arn:aws:sqs:us-east-1:000000000000:jobs")).toBeUndefined();
    expect(arnMessages("sns", "arn:aws:sns:us-east-1:000000000000:news")).toBeUndefined();
  });
});
