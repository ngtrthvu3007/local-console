import { ReferenceLink } from "@shared/components/MissingReference.tsx";
import { useStateMachineExists } from "../hooks/useStateMachines.ts";
import { stepfunctionsRoutes } from "@localconsole/core/stepfunctions";

export function StateMachineLink({ name }: { name: string }) {
  const exists = useStateMachineExists(name).data;
  return (
    <ReferenceLink
      name={name}
      href={stepfunctionsRoutes.stateMachine(name)}
      missing={exists === false}
    />
  );
}
