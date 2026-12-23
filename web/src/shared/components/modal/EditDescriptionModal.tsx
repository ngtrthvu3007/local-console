import type { UseMutationResult } from "@tanstack/react-query";
import { descriptionSchema } from "@localconsole/core/shared";
import { notifyOutcome } from "../../hooks/useNotify.ts";
import { useZodForm } from "../../hooks/useZodForm.ts";
import { FormInput } from "../form/FormFields.tsx";
import { FormModal } from "../form/FormModal.tsx";

interface Props {
  name: string;
  description: string;
  update: UseMutationResult<unknown, Error, string>;
  onDismiss: () => void;
}

export function EditDescriptionModal({ name, description, update, onDismiss }: Props) {
  const form = useZodForm(descriptionSchema, { description });

  const submit = form.handleSubmit((values) =>
    update.mutate(
      values.description,
      notifyOutcome({
        success: `Updated the description of ${name}`,
        errorHeader: "Couldn't update the description",
        then: onDismiss,
      }),
    ),
  );

  return (
    <FormModal
      header='Edit description'
      actionText='Save'
      loading={update.isPending}
      onSubmit={submit}
      onDismiss={onDismiss}
    >
      <FormInput control={form.control} name='description' label='Description' autoFocus />
    </FormModal>
  );
}
