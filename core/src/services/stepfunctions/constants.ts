import { KIBIBYTE } from "#shared/constants.ts";

export const DEFAULT_EXECUTION_INPUT = "{}";
export const EXECUTION_NAME_MAX_LENGTH = 80;
export const EXECUTION_INPUT_MAX_BYTES = 256 * KIBIBYTE;
export const RUNNING_STATUS = "RUNNING";

export const STEP_STATUSES = [
  "succeeded",
  "caught",
  "running",
  "failed",
  "aborted",
  "timedOut",
] as const;
export type StepStatus = (typeof STEP_STATUSES)[number];

// Steps still open when the execution stopped take the execution's status
export const STEP_STATUS_OF_EXECUTION: Record<string, StepStatus> = {
  RUNNING: "running",
  SUCCEEDED: "succeeded",
  FAILED: "failed",
  TIMED_OUT: "timedOut",
  ABORTED: "aborted",
};
