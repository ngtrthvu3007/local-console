import Alert from "@cloudscape-design/components/alert";
import { Controller } from "react-hook-form";
import { z } from "zod";
import { FormModal } from "@shared/components/form";
import { notifySuccess, useZodForm } from "@shared/hooks";
import { errorMessage } from "@localconsole/core/shared";
import { newCustomAttributesSchema } from "@localconsole/core/cognito";
import { useAddCustomAttributes } from "../hooks/usePools.ts";
import { CustomAttributesField } from "./CustomAttributesField.tsx";

const formSchema = z.object({ customAttributes: newCustomAttributesSchema });

export function AddCustomAttributesModal({
  poolId,
  onDismiss,
}: {
  poolId: string;
  onDismiss: () => void;
}) {
  const add = useAddCustomAttributes(poolId);
  const form = useZodForm(formSchema, { customAttributes: [""] });

  const submit = form.handleSubmit((values) =>
    add.mutate(values.customAttributes, {
      onSuccess: () => {
        notifySuccess("Added custom attributes");
        onDismiss();
      },
    }),
  );

  return (
    <FormModal
      header='Add custom attributes'
      actionText='Add'
      loading={add.isPending}
      onSubmit={submit}
      onDismiss={onDismiss}
    >
      {add.isError && <Alert type='error'>{errorMessage(add.error)}</Alert>}
      <Controller
        control={form.control}
        name='customAttributes'
        render={({ field }) => (
          <CustomAttributesField
            names={field.value}
            onChange={field.onChange}
            errors={form.formState.errors.customAttributes}
            label='Attributes'
          />
        )}
      />
    </FormModal>
  );
}
