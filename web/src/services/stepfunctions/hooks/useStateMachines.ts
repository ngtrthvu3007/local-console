import { useQuery } from "@tanstack/react-query";
import { isStateMachineMissing, type StateMachine } from "@localconsole/core/stepfunctions";
import { existsQuery } from "@shared/aws.ts";
import { useInvalidatingMutation } from "@shared/hooks";
import { useStepFunctionsService } from "./useStepFunctionsService.ts";

export const STEPFUNCTIONS_QUERY_ROOT = "stepfunctions";
const stateMachinesQueryKey = [STEPFUNCTIONS_QUERY_ROOT, "state-machines"];
const stateMachineQueryKey = (name: string, part?: string) =>
  part
    ? [STEPFUNCTIONS_QUERY_ROOT, "state-machine", name, part]
    : [STEPFUNCTIONS_QUERY_ROOT, "state-machine", name];

export function useStateMachines() {
  const sfn = useStepFunctionsService();

  return useQuery({ queryKey: stateMachinesQueryKey, queryFn: sfn.listStateMachines });
}

export function useStateMachine(name: string) {
  const sfn = useStepFunctionsService();

  return useQuery({
    queryKey: stateMachineQueryKey(name),
    queryFn: () => sfn.getStateMachine(name),
    retry: false,
  });
}

export function useStateMachineExists(name: string) {
  const sfn = useStepFunctionsService();

  return useQuery(
    existsQuery(
      stateMachineQueryKey(name, "exists"),
      () => sfn.getStateMachine(name),
      isStateMachineMissing,
    ),
  );
}

export function useCreateStateMachine() {
  const sfn = useStepFunctionsService();

  return useInvalidatingMutation(sfn.createStateMachine, [STEPFUNCTIONS_QUERY_ROOT]);
}

export function useUpdateStateMachine({ name, arn }: StateMachine) {
  const sfn = useStepFunctionsService();

  return useInvalidatingMutation(
    (definition: string) => sfn.updateStateMachine(arn, definition),
    stateMachineQueryKey(name),
  );
}

// Only the list: the detail page is still open and would flash "not found"
export function useDeleteStateMachine() {
  const sfn = useStepFunctionsService();

  return useInvalidatingMutation(sfn.deleteStateMachine, stateMachinesQueryKey);
}
