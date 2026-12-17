import type { S3Client } from "@aws-sdk/client-s3";
import { describe, expect, it } from "vitest";
import { editMetadata, restoreVersion } from "#services/s3/operations/objectDetails.ts";

const EXPIRES = new Date("2030-01-01T00:00:00Z");
const HEAD = {
  ContentType: "text/css",
  CacheControl: "max-age=60",
  ContentDisposition: "inline",
  ContentEncoding: "gzip",
  ContentLanguage: "en",
  Expires: EXPIRES,
  StorageClass: "STANDARD_IA",
  ServerSideEncryption: "aws:kms",
  SSEKMSKeyId: "key-1",
  ETag: "etag",
};
const ENCRYPTION = { ServerSideEncryption: "aws:kms", SSEKMSKeyId: "key-1" };

function fakeClient() {
  const copies: object[] = [];
  const heads: object[] = [];
  const client = {
    send: async (command: { constructor: { name: string }; input: object }) => {
      if (command.constructor.name === "HeadObjectCommand") {
        heads.push(command.input);
        return HEAD;
      }
      copies.push(command.input);
      return {};
    },
  } as unknown as S3Client;
  return { client, copies, heads };
}

describe("copying an object onto itself", () => {
  it("editMetadata keeps the headers, storage class and encryption it wasn't asked to change", async () => {
    const { client, copies } = fakeClient();
    await editMetadata(client, "b", {
      key: "a.css",
      contentType: "text/css",
      metadata: { v: "2" },
    });

    expect(copies).toEqual([
      expect.objectContaining({
        ContentType: "text/css",
        Metadata: { v: "2" },
        CacheControl: "max-age=60",
        ContentDisposition: "inline",
        ContentEncoding: "gzip",
        ContentLanguage: "en",
        Expires: EXPIRES,
        StorageClass: "STANDARD_IA",
        ...ENCRYPTION,
      }),
    ]);
    expect(copies[0]).not.toHaveProperty("ETag");
  });

  it("restoreVersion keeps the encryption of the version it restores", async () => {
    const { client, copies, heads } = fakeClient();
    await restoreVersion(client, "b", { key: "a.css", versionId: "v1" });

    expect(heads).toEqual([expect.objectContaining({ VersionId: "v1" })]);
    expect(copies).toEqual([expect.objectContaining(ENCRYPTION)]);
  });

  it("lets the copy name a missing version: a HEAD error has no message", async () => {
    const missing = (name: string) =>
      Object.assign(new Error(name), { $metadata: { httpStatusCode: 404 } });
    const client = {
      send: async (command: { constructor: { name: string } }) => {
        throw missing(
          command.constructor.name === "HeadObjectCommand" ? "Unknown" : "NoSuchVersion",
        );
      },
    } as unknown as S3Client;

    await expect(restoreVersion(client, "b", { key: "a", versionId: "v" })).rejects.toThrow(
      "NoSuchVersion",
    );
  });
});
