import { FormInput, FormModal } from "@shared/components/form";
import { notifyOutcome, useZodForm } from "@shared/hooks";
import { useCreateConfigurationSet } from "../hooks/useConfigurationSets.ts";
import { createConfigurationSetSchema } from "@localconsole/core/ses";

interface Props {
  onDismiss: () => void;
  onCreated: (name: string) => void;
}

export function CreateConfigurationSetModal({ onDismiss, onCreated }: Props) {
  const create = useCreateConfigurationSet();
  const form = useZodForm(createConfigurationSetSchema, { name: "" });

  const submit = form.handleSubmit(({ name }) =>
    create.mutate(
      name,
      notifyOutcome({
        success: `Created configuration set ${name}`,
        errorHeader: "Couldn't create the configuration set",
        then: () => {
          onDismiss();
          onCreated(name);
        },
      }),
    ),
  );

  return (
    <FormModal
      header='Create configuration set'
      actionText='Create'
      loading={create.isPending}
      onSubmit={submit}
      onDismiss={onDismiss}
    >
      <FormInput
        control={form.control}
        name='name'
        label='Name'
        placeholder='transactional'
        constraintText='Letters, numbers, hyphens and underscores. Up to 64 characters.'
        autoFocus
      />
    </FormModal>
  );
}
