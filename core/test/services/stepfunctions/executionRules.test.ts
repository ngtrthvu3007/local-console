import { describe, expect, it } from "vitest";
import type { DescribeExecutionCommandOutput } from "@aws-sdk/client-sfn";
import { EXECUTION_INPUT_MAX_BYTES } from "#services/stepfunctions/constants.ts";
import { assertRunning, canRerun, rerunInputOf } from "#services/stepfunctions/executionRules.ts";
import { INPUT_TOO_LARGE_MESSAGE, startExecutionSchema } from "#services/stepfunctions/schemas.ts";
import { byteLength } from "#shared/utils/format.ts";

const execution = (fields: Partial<DescribeExecutionCommandOutput>) =>
  ({ name: "run-1", input: '{"n":1}', ...fields }) as DescribeExecutionCommandOutput;

const inputOfBytes = (bytes: number) => {
  const overhead = byteLength(JSON.stringify({ x: "" }));

  return JSON.stringify({ x: "y".repeat(bytes - overhead) });
};

describe("startExecutionSchema input size", () => {
  it("accepts exactly 256 KB and refuses one byte more", () => {
    const atLimit = inputOfBytes(EXECUTION_INPUT_MAX_BYTES);
    const overLimit = inputOfBytes(EXECUTION_INPUT_MAX_BYTES + 1);

    expect(byteLength(atLimit)).toBe(EXECUTION_INPUT_MAX_BYTES);
    expect(startExecutionSchema.safeParse({ name: "", input: atLimit }).success).toBe(true);

    const result = startExecutionSchema.safeParse({ name: "", input: overLimit });
    expect(result.error?.issues.map((issue) => issue.message)).toEqual([INPUT_TOO_LARGE_MESSAGE]);
    expect(INPUT_TOO_LARGE_MESSAGE).toBe("Use at most 256 KB: AWS refuses a bigger input.");
  });
});

describe("rerunInputOf", () => {
  it("returns the input of the execution", () => {
    expect(rerunInputOf(execution({}))).toBe('{"n":1}');
    expect(canRerun(execution({}))).toBe(true);
  });

  it("refuses an input AWS left out because it is too large", () => {
    const large = execution({ inputDetails: { included: false } });

    expect(() => rerunInputOf(large)).toThrow(
      "The input of run-1 wasn't included because it's too large, so it can't be reused. Send input instead.",
    );
    expect(canRerun(large)).toBe(false);
  });
});

describe("assertRunning", () => {
  it("passes for RUNNING", () => {
    expect(() => assertRunning(execution({ status: "RUNNING" }))).not.toThrow();
  });

  it.each(["SUCCEEDED", "ABORTED"] as const)("throws for %s", (status) => {
    expect(() => assertRunning(execution({ status }))).toThrow(
      `Execution run-1 isn't running (${status}).`,
    );
  });
});
