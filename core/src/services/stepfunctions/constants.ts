import { KIBIBYTE } from "#shared/constants.ts";

export const DEFAULT_EXECUTION_INPUT = "{}";
export const EXECUTION_NAME_MAX_LENGTH = 80;
export const EXECUTION_INPUT_MAX_BYTES = 256 * KIBIBYTE;

export const STATE_MACHINE_NAME_MAX_LENGTH = 80;
export const STATE_MACHINE_NAME_PATTERN = /^[A-Za-z0-9_-]+$/;
export const DEFAULT_DEFINITION = `{
  "StartAt": "Hello",
  "States": {
    "Hello": {
      "Type": "Pass",
      "Result": { "message": "Hello" },
      "End": true
    }
  }
}`;
export const EXECUTIONS_REMAIN_NOTE =
  "Its executions stay in Floci. Create a state machine with the same name and they show up again.";

export const EXPRESS_NOT_LISTED =
  "Step Functions doesn't list the executions of an Express state machine.";

export const RUNNING_STATUS = "RUNNING";

const STEP_STATUSES = ["succeeded", "caught", "running", "failed", "aborted", "timedOut"] as const;
export type StepStatus = (typeof STEP_STATUSES)[number];

// Steps still open when the execution stopped take the execution's status
export const STEP_STATUS_OF_EXECUTION: Record<string, StepStatus> = {
  RUNNING: "running",
  SUCCEEDED: "succeeded",
  FAILED: "failed",
  TIMED_OUT: "timedOut",
  ABORTED: "aborted",
};
