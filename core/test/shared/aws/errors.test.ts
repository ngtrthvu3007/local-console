import { describe, expect, it } from "vitest";
import { orEmptyWhenNotFound } from "#shared/aws/errors.ts";

// Lỗi giả có dạng lỗi AWS SDK: chỉ cần name và mã HTTP
const awsError = (name: string, httpStatusCode: number) => ({
  name,
  $metadata: { httpStatusCode },
});

const failingWith = (error: object) => () => Promise.reject(error);

describe("orEmptyWhenNotFound", () => {
  it("returns the empty value when the config was never set (NoSuchTagSet 404)", async () => {
    await expect(
      orEmptyWhenNotFound(failingWith(awsError("NoSuchTagSet", 404)), []),
    ).resolves.toEqual([]);
  });

  it("returns the empty value for ResourceNotFoundException with code 400", async () => {
    await expect(
      orEmptyWhenNotFound(failingWith(awsError("ResourceNotFoundException", 400)), null),
    ).resolves.toBeNull();
  });

  it("rethrows NoSuchBucket even though it is a 404", async () => {
    const error = awsError("NoSuchBucket", 404);

    await expect(orEmptyWhenNotFound(failingWith(error), null)).rejects.toBe(error);
  });

  it("rethrows any other error (AccessDenied 403)", async () => {
    const error = awsError("AccessDenied", 403);

    await expect(orEmptyWhenNotFound(failingWith(error), null)).rejects.toBe(error);
  });
});
