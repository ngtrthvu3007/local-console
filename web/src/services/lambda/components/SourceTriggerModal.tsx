import type { ReactNode } from "react";
import type { FieldValues, Path, UseFormReturn } from "react-hook-form";
import type { UseMutationResult } from "@tanstack/react-query";
import type { EventSourceMappingConfiguration } from "@aws-sdk/client-lambda";
import Button from "@cloudscape-design/components/button";
import { FUNCTION_TABS, lambdaRoutes } from "@localconsole/core/lambda";
import { FormSelect } from "@shared/components/form/FormFields.tsx";
import { FormModal } from "@shared/components/form/FormModal.tsx";
import { useFollow } from "@shared/hooks/useFollow.ts";
import { notifyOutcome } from "@shared/hooks/useNotify.ts";
import { useFunctionOptions } from "../hooks/useTriggers.ts";

function ViewFunctionButton({ functionName }: { functionName: string }) {
  const follow = useFollow();
  return (
    <Button href={lambdaRoutes.function(functionName, FUNCTION_TABS.triggers)} onFollow={follow}>
      View function
    </Button>
  );
}

interface Props<TInput extends FieldValues, TOutput extends { functionName: string }> {
  form: UseFormReturn<TInput, unknown, TOutput>;
  addTrigger: UseMutationResult<unknown, Error, TOutput>;
  triggers?: EventSourceMappingConfiguration[];
  sourceName: string;
  /** Completes "<function> now runs when …", e.g. "items in orders change". */
  runsWhen: string;
  onDismiss: () => void;
  children: ReactNode;
}

export function SourceTriggerModal<
  TInput extends FieldValues,
  TOutput extends { functionName: string },
>({
  form,
  addTrigger,
  triggers,
  sourceName,
  runsWhen,
  onDismiss,
  children,
}: Props<TInput, TOutput>) {
  const functionOptions = useFunctionOptions(triggers);

  const submit = form.handleSubmit((values) =>
    addTrigger.mutate(
      values,
      notifyOutcome({
        success: `${values.functionName} now runs when ${runsWhen}`,
        successAction: <ViewFunctionButton functionName={values.functionName} />,
        errorHeader: "Couldn't add the trigger",
        then: onDismiss,
      }),
    ),
  );

  return (
    <FormModal
      header={`Add Lambda trigger to ${sourceName}`}
      actionText='Add'
      loading={addTrigger.isPending}
      onSubmit={submit}
      onDismiss={onDismiss}
    >
      <FormSelect
        control={form.control}
        name={"functionName" as Path<TInput>}
        label='Function'
        placeholder='Choose a function'
        empty='No functions'
        options={functionOptions}
      />
      {children}
    </FormModal>
  );
}
