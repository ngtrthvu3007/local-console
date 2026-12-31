import type { SFNClient } from "@aws-sdk/client-sfn";
import { bindClient } from "#shared/utils/bindClient.ts";
import {
  getExecution,
  getExecutionHistory,
  listExecutions,
  startExecution,
  stopExecution,
} from "./operations/executions.ts";
import {
  createStateMachine,
  deleteStateMachine,
  getStateMachine,
  listStateMachines,
  updateStateMachine,
} from "./operations/stateMachines.ts";

interface StepFunctionsDeps {
  region: string;
}

export const createStepFunctionsService = (sfn: SFNClient, { region }: StepFunctionsDeps) => ({
  ...bindClient(sfn, {
    listStateMachines,
    createStateMachine,
    updateStateMachine,
    deleteStateMachine,
    listExecutions,
    getExecution,
    getExecutionHistory,
    startExecution,
    stopExecution,
  }),
  getStateMachine: (name: string) => getStateMachine(sfn, region, name),
});

export type StepFunctionsService = ReturnType<typeof createStepFunctionsService>;
