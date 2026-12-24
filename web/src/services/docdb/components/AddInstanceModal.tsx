import { FormInput, FormModal, FormSelect } from "@shared/components/form";
import { notifyOutcome, useZodForm } from "@shared/hooks";
import {
  CLASS_OPTIONS,
  DEFAULT_INSTANCE_CLASS,
  IDENTIFIER_RULE,
  addInstanceSchema,
} from "@localconsole/core/docdb";
import { useAddInstance } from "../hooks/useInstances.ts";

interface Props {
  cluster: string;
  suggestedId: string;
  onDismiss: () => void;
}

export function AddInstanceModal({ cluster, suggestedId, onDismiss }: Props) {
  const addInstance = useAddInstance(cluster);
  const form = useZodForm(addInstanceSchema, {
    identifier: suggestedId,
    instanceClass: DEFAULT_INSTANCE_CLASS,
  });

  const submit = form.handleSubmit((values) =>
    addInstance.mutate(
      values,
      notifyOutcome({
        success: `Added instance ${values.identifier}`,
        errorHeader: `Couldn't add ${values.identifier}`,
        then: onDismiss,
      }),
    ),
  );

  return (
    <FormModal
      header={`Add instance to ${cluster}`}
      actionText='Add instance'
      loading={addInstance.isPending}
      onSubmit={submit}
      onDismiss={onDismiss}
    >
      <FormInput
        control={form.control}
        name='identifier'
        label='Instance identifier'
        placeholder='orders-db-2'
        constraintText={IDENTIFIER_RULE}
        autoFocus
      />
      <FormSelect
        control={form.control}
        name='instanceClass'
        label='Instance class'
        options={CLASS_OPTIONS}
      />
    </FormModal>
  );
}
