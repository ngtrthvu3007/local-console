import { describe, expect, it } from "vitest";
import { streamChangeWarning } from "#services/dynamodb/constants.ts";
import { toStreamChange, toTimeToLiveChange } from "#services/dynamodb/operations/settings.ts";

describe("toTimeToLiveChange", () => {
  it("keeps the current attribute when TTL is turned off", () => {
    expect(
      toTimeToLiveChange(
        { enabled: false },
        { TimeToLiveStatus: "ENABLED", AttributeName: "expiresAt" },
      ),
    ).toEqual({ enabled: false, attributeName: "expiresAt" });
  });

  it("keeps TTL on when only the attribute changes", () => {
    expect(
      toTimeToLiveChange(
        { attributeName: "ttl" },
        { TimeToLiveStatus: "ENABLED", AttributeName: "expiresAt" },
      ),
    ).toEqual({ enabled: true, attributeName: "ttl" });
  });
});

describe("toStreamChange", () => {
  const current = { StreamEnabled: true, StreamViewType: "KEYS_ONLY" } as const;

  it("keeps the stream on when only the view type changes", () => {
    expect(toStreamChange({ viewType: "NEW_IMAGE" }, current)).toEqual({
      enabled: true,
      viewType: "NEW_IMAGE",
      current,
    });
  });

  it("keeps the current view type when the stream is turned off", () => {
    expect(toStreamChange({ enabled: false }, current)).toEqual({
      enabled: false,
      viewType: "KEYS_ONLY",
      current,
    });
  });

  it("uses the form defaults for a table without a stream", () => {
    expect(toStreamChange({}, undefined)).toEqual({
      enabled: false,
      viewType: "NEW_AND_OLD_IMAGES",
      current: undefined,
    });
  });
});

describe("streamChangeWarning", () => {
  const current = { StreamEnabled: true, StreamViewType: "KEYS_ONLY" } as const;

  it("warns that triggers stop receiving changes when the stream is turned off", () => {
    expect(streamChangeWarning(current, { enabled: false, viewType: "KEYS_ONLY" }, 2)).toBe(
      "Item changes stop reaching 2 Lambda triggers.",
    );
  });

  it("does not warn when a stream without triggers is turned off", () => {
    expect(
      streamChangeWarning(current, { enabled: false, viewType: "KEYS_ONLY" }, 0),
    ).toBeUndefined();
  });

  it("warns that the ARN changes when the view type changes", () => {
    expect(streamChangeWarning(current, { enabled: true, viewType: "NEW_IMAGE" }, 0)).toBe(
      "The stream is turned off and on again, so its ARN changes.",
    );
  });

  it("asks to add triggers again when the view type changes", () => {
    expect(streamChangeWarning(current, { enabled: true, viewType: "NEW_IMAGE" }, 1)).toBe(
      "The stream is turned off and on again, so its ARN changes. 1 Lambda trigger on the old stream must be added again.",
    );
  });

  it("does not warn when nothing changes", () => {
    expect(
      streamChangeWarning(current, { enabled: true, viewType: "KEYS_ONLY" }, 2),
    ).toBeUndefined();
  });

  it("does not warn when a stream is turned on", () => {
    expect(
      streamChangeWarning(undefined, { enabled: true, viewType: "KEYS_ONLY" }, 0),
    ).toBeUndefined();
  });
});
