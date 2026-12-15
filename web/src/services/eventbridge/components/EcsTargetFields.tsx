import type { Control, FieldValues, Path } from "react-hook-form";
import { NetworkFields } from "../../ecs/components/NetworkFields.tsx";
import { TaskDefinitionFields } from "../../ecs/components/TaskDefinitionFields.tsx";

interface Props<TValues extends FieldValues> {
  control: Control<TValues, unknown, FieldValues>;
  names: {
    family: Path<TValues>;
    revision: Path<TValues>;
    subnets: Path<TValues>;
    securityGroups: Path<TValues>;
  };
}

export const ECS_TARGET_NAMES = {
  family: "taskFamily",
  revision: "taskRevision",
  subnets: "subnets",
  securityGroups: "securityGroups",
} as const;

export function EcsTargetFields<TValues extends FieldValues>({ control, names }: Props<TValues>) {
  return (
    <>
      <TaskDefinitionFields control={control} names={names} />
      <NetworkFields control={control} names={names} />
    </>
  );
}
