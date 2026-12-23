import { FormInput, FormModal } from "@shared/components/form";
import { notifyOutcome, useZodForm } from "@shared/hooks";
import { NAME_MAX_LENGTH, nameConstraint, createGroupSchema } from "@localconsole/core/eventbridge";
import { useCreateGroup } from "../hooks/useSchedules.ts";

interface Props {
  onCreated: (name: string) => void;
  onDismiss: () => void;
}

export function CreateGroupModal({ onCreated, onDismiss }: Props) {
  const createGroup = useCreateGroup();
  const form = useZodForm(createGroupSchema, { name: "" });

  const submit = form.handleSubmit(({ name }) =>
    createGroup.mutate(
      name,
      notifyOutcome({
        success: `Created schedule group ${name}`,
        errorHeader: `Couldn't create ${name}`,
        then: () => {
          onCreated(name);
          onDismiss();
        },
      }),
    ),
  );

  return (
    <FormModal
      header='Create schedule group'
      actionText='Create group'
      loading={createGroup.isPending}
      onSubmit={submit}
      onDismiss={onDismiss}
    >
      <FormInput
        control={form.control}
        name='name'
        label='Name'
        constraintText={nameConstraint(NAME_MAX_LENGTH)}
        placeholder='jobs'
        autoFocus
      />
    </FormModal>
  );
}
