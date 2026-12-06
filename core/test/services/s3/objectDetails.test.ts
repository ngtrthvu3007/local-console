import { describe, expect, it } from "vitest";
import type { PutObjectCommandInput, S3Client } from "@aws-sdk/client-s3";
import { putObject } from "#services/s3/operations/objectDetails.ts";

const BUCKET = "invoices";
const KEY = "scans/2026-11.json";
const KMS_KEY_ARN = "arn:aws:kms:us-east-1:000000000000:key/0b6c5e3a-7f1d-4c2b-9a8e-3d5f6a7b8c9d";

// Gửi PutObject với kmsKeyId cho trước, trả input mà S3 nhận được
async function sentInput(kmsKeyId?: string): Promise<PutObjectCommandInput> {
  const sent: PutObjectCommandInput[] = [];
  const client = {
    send: async (command: { input: PutObjectCommandInput }) => {
      sent.push(command.input);
      return {};
    },
  } as unknown as S3Client;

  await putObject(client, BUCKET, {
    key: KEY,
    body: new TextEncoder().encode('{"total":42}'),
    contentType: "application/json",
    kmsKeyId,
  });
  return sent[0];
}

describe("putObject", () => {
  // Cùng luật với upload của UI (uploadQueue.tsx): không có kmsKeyId = để bucket tự quyết
  it("sends no SSE fields when kmsKeyId is not given", async () => {
    const input = await sentInput();
    expect(input).toMatchObject({ Bucket: BUCKET, Key: KEY, ContentType: "application/json" });
    expect(input).not.toHaveProperty("ServerSideEncryption");
    expect(input).not.toHaveProperty("SSEKMSKeyId");
  });

  it("uses SSE-KMS with the AWS managed key when kmsKeyId is empty", async () => {
    const input = await sentInput("");
    expect(input).toMatchObject({ ServerSideEncryption: "aws:kms", SSEKMSKeyId: undefined });
  });

  it("uses SSE-KMS with the given key", async () => {
    const input = await sentInput(KMS_KEY_ARN);
    expect(input).toMatchObject({ ServerSideEncryption: "aws:kms", SSEKMSKeyId: KMS_KEY_ARN });
  });
});
