import { ExecutionDoesNotExist, StateMachineTypeNotSupported } from "@aws-sdk/client-sfn";
import { describe, expect, it } from "vitest";
import { isListingUnsupported } from "#services/stepfunctions/operations/executions.ts";

const DETAILS = { message: "refused", $metadata: {} };

describe("isListingUnsupported", () => {
  it("is true only when the state machine type can't be listed", () => {
    expect(isListingUnsupported(new StateMachineTypeNotSupported(DETAILS))).toBe(true);
    expect(isListingUnsupported(new ExecutionDoesNotExist(DETAILS))).toBe(false);
    expect(isListingUnsupported(null)).toBe(false);
  });
});
