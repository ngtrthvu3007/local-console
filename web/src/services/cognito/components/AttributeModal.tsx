import Box from "@cloudscape-design/components/box";
import FormField from "@cloudscape-design/components/form-field";
import { FormInput, FormModal, FormSelect } from "@shared/components/form";
import { notifyOutcome, useZodForm } from "@shared/hooks";
import { EMAIL_ATTRIBUTE, attributeSchema, type AttributeForm } from "@localconsole/core/cognito";
import { useUpdateUserAttributes } from "../hooks/useUsers.ts";

const EMAIL_EDIT_HINT =
  "If the pool auto-verifies email, Floci sets email_verified to false and emails a code.";

interface Props {
  poolId: string;
  username: string;
  editing?: { name: string; value: string };
  addableNames: string[];
  onDismiss: () => void;
}

export function AttributeModal({ poolId, username, editing, addableNames, onDismiss }: Props) {
  const update = useUpdateUserAttributes(poolId, username);

  const form = useZodForm(attributeSchema, {
    name: editing?.name ?? "",
    value: editing?.value ?? "",
  } satisfies AttributeForm);

  const name = editing?.name ?? form.watch("name");

  const submit = form.handleSubmit((values) =>
    update.mutate(
      [{ Name: values.name, Value: values.value }],
      notifyOutcome({
        success: `${editing ? "Saved" : "Added"} attribute ${values.name}`,
        errorHeader: `Couldn't save ${values.name}`,
        then: onDismiss,
      }),
    ),
  );

  return (
    <FormModal
      header={editing ? "Edit attribute" : "Add attribute"}
      actionText={editing ? "Save" : "Add attribute"}
      loading={update.isPending}
      onSubmit={submit}
      onDismiss={onDismiss}
    >
      {editing ? (
        <FormField label='Name'>
          <Box>{editing.name}</Box>
        </FormField>
      ) : (
        <FormSelect
          control={form.control}
          name='name'
          label='Name'
          placeholder='Choose an attribute'
          empty='This user already has every attribute in the schema.'
          options={addableNames.map((value) => ({ value }))}
        />
      )}
      <FormInput
        control={form.control}
        name='value'
        label='Value'
        description={name === EMAIL_ATTRIBUTE ? EMAIL_EDIT_HINT : undefined}
        autoFocus={Boolean(editing)}
      />
    </FormModal>
  );
}
