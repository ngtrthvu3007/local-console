import { Controller } from "react-hook-form";
import { FormModal } from "@shared/components/form/FormModal.tsx";
import { FormValueEditor } from "@shared/components/ValueEditor.tsx";
import { notifyOutcome } from "@shared/hooks/useNotify.ts";
import { useZodForm } from "@shared/hooks/useZodForm.ts";
import { usePutSecretValue } from "../hooks/useSecrets.ts";
import {
  keyValueSchema,
  plaintextSchema,
  textOfKeyValue,
  type KeyValue,
} from "@localconsole/core/secretsmanager";
import { KeyValueEditor } from "@shared/components/KeyValueEditor.tsx";

interface Props {
  name: string;
  plaintext: string;
  entries?: KeyValue[]; // có thì sửa dạng key/value, không thì sửa plaintext
  onDismiss: () => void;
}

// Chỉ mount khi mở. Plaintext lưu nguyên văn, không format lại: app có thể đọc đúng từng ký tự
export function EditSecretValueModal({ name, plaintext, entries, onDismiss }: Props) {
  const put = usePutSecretValue(name);
  const keyValueForm = useZodForm(keyValueSchema, { entries: entries ?? [] });
  const plaintextForm = useZodForm(plaintextSchema, { plaintext });

  const save = (value: string) =>
    put.mutate(
      value,
      notifyOutcome({
        success: `Saved the value of ${name}`,
        errorHeader: "Couldn't save the value",
        then: onDismiss,
      }),
    );

  const submit = entries
    ? keyValueForm.handleSubmit((values) => save(textOfKeyValue(values.entries)))
    : plaintextForm.handleSubmit((values) => save(values.plaintext));

  return (
    <FormModal
      size='large'
      header='Edit secret value'
      actionText='Save'
      loading={put.isPending}
      onSubmit={submit}
      onDismiss={onDismiss}
    >
      {entries ? (
        <Controller
          control={keyValueForm.control}
          name='entries'
          render={({ field, formState }) => (
            <KeyValueEditor
              items={field.value}
              onChange={field.onChange}
              keyError={(index) => formState.errors.entries?.[index]?.key?.message}
            />
          )}
        />
      ) : (
        <FormValueEditor
          control={plaintextForm.control}
          name='plaintext'
          label='Plaintext'
          language='text'
        />
      )}
    </FormModal>
  );
}
