import { useNavigate } from "react-router";
import { FormInput, FormModal, FormValueEditor } from "@shared/components/form";
import { notifyOutcome, useZodForm } from "@shared/hooks";
import {
  DEFAULT_EXECUTION_INPUT,
  EXECUTION_NAME_MAX_LENGTH,
  startExecutionSchema,
  stepfunctionsRoutes,
} from "@localconsole/core/stepfunctions";
import { SHORT_EDITOR_HEIGHT_PX } from "@shared/constants.ts";
import { useStartExecution } from "../hooks/useExecutions.ts";

interface Props {
  machineArn: string;
  initialInput?: string;
  onDismiss: () => void;
}

export function StartExecutionModal({
  machineArn,
  initialInput = DEFAULT_EXECUTION_INPUT,
  onDismiss,
}: Props) {
  const navigate = useNavigate();
  const start = useStartExecution(machineArn);
  const form = useZodForm(startExecutionSchema, { name: "", input: initialInput });

  const submit = form.handleSubmit((values) =>
    start.mutate(
      values,
      notifyOutcome({
        success: "Started execution",
        errorHeader: "Couldn't start the execution",
        then: (executionArn) => navigate(stepfunctionsRoutes.execution(executionArn)),
      }),
    ),
  );

  return (
    <FormModal
      header='Start execution'
      actionText='Start execution'
      loading={start.isPending}
      onSubmit={submit}
      onDismiss={onDismiss}
    >
      <FormInput
        control={form.control}
        name='name'
        label='Name - optional'
        description={`Up to ${EXECUTION_NAME_MAX_LENGTH} characters. Leave empty for a generated ID.`}
      />
      <FormValueEditor
        control={form.control}
        name='input'
        label='Input'
        height={SHORT_EDITOR_HEIGHT_PX}
      />
    </FormModal>
  );
}
