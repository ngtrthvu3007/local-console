import { describe, expect, it } from "vitest";
import { S3Client } from "@aws-sdk/client-s3";
import { transferObjects } from "#services/s3/operations/objects.ts";
import { TRANSFER_INTO_SOURCE_MESSAGE } from "#services/s3/constants.ts";

const BUCKET = "invoices";

function fakeClient(keys: string[]) {
  const sent: string[] = [];
  const client = new S3Client({ region: "us-east-1" });
  client.send = (async (command: { constructor: { name: string }; input: { Prefix?: string } }) => {
    sent.push(command.constructor.name);
    if (command.constructor.name === "ListObjectsV2Command") {
      const prefix = command.input.Prefix ?? "";
      return { Contents: keys.filter((key) => key.startsWith(prefix)).map((Key) => ({ Key })) };
    }
    return {};
  }) as unknown as typeof client.send;
  return { client, sent };
}

const rows = (keys: string[]) =>
  keys.map((key) => ({ key, name: key, isFolder: key.endsWith("/") }));

describe("transferObjects", () => {
  it("refuses before copying when a target is another selected source", async () => {
    const { client, sent } = fakeClient(["d/x", "x"]);
    await expect(
      transferObjects(client, BUCKET, {
        rows: rows(["d/", "x"]),
        sourcePrefix: "",
        destinationBucket: BUCKET,
        destinationPrefix: "d/",
        move: true,
      }),
    ).rejects.toThrow(TRANSFER_INTO_SOURCE_MESSAGE);
    expect(sent).not.toContain("CopyObjectCommand");
    expect(sent).not.toContain("DeleteObjectsCommand");
  });

  it("copies when the targets are not sources", async () => {
    const { client, sent } = fakeClient(["x"]);
    const result = await transferObjects(client, BUCKET, {
      rows: rows(["x"]),
      sourcePrefix: "",
      destinationBucket: BUCKET,
      destinationPrefix: "d/",
      move: false,
    });
    expect(result.count).toBe(1);
    expect(sent).toContain("CopyObjectCommand");
  });
});

describe("a renamed object", () => {
  it("keeps its encryption and storage class", async () => {
    const copies: object[] = [];
    const client = new S3Client({ region: "us-east-1" });
    client.send = (async (command: { constructor: { name: string }; input: object }) => {
      if (command.constructor.name === "HeadObjectCommand")
        return { ServerSideEncryption: "aws:kms", SSEKMSKeyId: "k", StorageClass: "STANDARD_IA" };
      if (command.constructor.name === "CopyObjectCommand") copies.push(command.input);
      return {};
    }) as unknown as typeof client.send;

    await transferObjects(client, BUCKET, {
      rows: rows(["x"]),
      sourcePrefix: "",
      destinationBucket: BUCKET,
      destinationPrefix: "",
      newName: "y",
      move: true,
    });

    expect(copies).toEqual([
      expect.objectContaining({
        Key: "y",
        ServerSideEncryption: "aws:kms",
        SSEKMSKeyId: "k",
        StorageClass: "STANDARD_IA",
      }),
    ]);
  });
});
