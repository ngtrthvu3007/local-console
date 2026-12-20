import { describe, expect, it } from "vitest";
import {
  DEFAULT_PINNED,
  keepPinOrder,
  parsePinned,
  togglePinned,
} from "../../src/shared/pinnedServices.ts";

const ids = ["s3", "sqs", "ses", "lambda", "sns"];

describe("parsePinned", () => {
  it("falls back to defaults when never saved or broken", () => {
    expect(parsePinned(null, ids)).toEqual(DEFAULT_PINNED);
    expect(parsePinned("{bad", ids)).toEqual(DEFAULT_PINNED);
    expect(parsePinned('{"a":1}', ids)).toEqual(DEFAULT_PINNED);
  });

  it("keeps known ids in order", () => {
    expect(parsePinned('["sqs","gone",1]', ids)).toEqual(["sqs"]);
  });

  it("keeps an empty list empty", () => {
    expect(parsePinned("[]", ids)).toEqual([]);
  });
});

describe("keepPinOrder", () => {
  it("keeps kept pins in their order and appends new picks", () => {
    expect(keepPinOrder(["sqs", "s3", "ses"], ["lambda", "s3", "sqs", "sns"])).toEqual([
      "sqs",
      "s3",
      "lambda",
      "sns",
    ]);
  });
});

describe("togglePinned", () => {
  it("appends or removes", () => {
    expect(togglePinned(["s3"], "sqs")).toEqual(["s3", "sqs"]);
    expect(togglePinned(["s3", "sqs"], "s3")).toEqual(["sqs"]);
  });
});
