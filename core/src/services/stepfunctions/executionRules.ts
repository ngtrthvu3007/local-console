import type { DescribeExecutionCommandOutput } from "@aws-sdk/client-sfn";
import { RUNNING_STATUS } from "./constants.ts";

export const canRerun = (execution: DescribeExecutionCommandOutput) =>
  execution.inputDetails?.included !== false;

export function rerunInputOf(execution: DescribeExecutionCommandOutput) {
  if (!canRerun(execution))
    throw new Error(
      `The input of ${execution.name} wasn't included because it's too large, so it can't be reused. Send input instead.`,
    );

  return execution.input ?? "";
}

export function assertRunning(execution: DescribeExecutionCommandOutput) {
  if (execution.status !== RUNNING_STATUS)
    throw new Error(`Execution ${execution.name} isn't running (${execution.status}).`);
}
