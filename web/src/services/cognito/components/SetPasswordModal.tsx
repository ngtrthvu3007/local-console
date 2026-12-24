import Toggle from "@cloudscape-design/components/toggle";
import { FormInput, FormModal } from "@shared/components/form";
import { notifyOutcome, useZodForm } from "@shared/hooks";
import { useSetUserPassword } from "../hooks/useUsers.ts";
import { SET_PASSWORD_DEFAULTS, setPasswordSchema } from "@localconsole/core/cognito";

interface Props {
  poolId: string;
  username: string;
  label: string;
  onDismiss: () => void;
}

export function SetPasswordModal({ poolId, username, label, onDismiss }: Props) {
  const setPassword = useSetUserPassword(poolId, username);
  const form = useZodForm(setPasswordSchema, SET_PASSWORD_DEFAULTS);

  const submit = form.handleSubmit((values) =>
    setPassword.mutate(
      values,
      notifyOutcome({
        success: `Password set for ${label}`,
        errorHeader: `Couldn't set password for ${label}`,
        then: onDismiss,
      }),
    ),
  );

  return (
    <FormModal
      header='Set password'
      actionText='Set password'
      loading={setPassword.isPending}
      onSubmit={submit}
      onDismiss={onDismiss}
    >
      <FormInput
        control={form.control}
        name='password'
        label='Password'
        type='password'
        autoFocus
      />
      <Toggle
        checked={form.watch("permanent")}
        onChange={({ detail }) => form.setValue("permanent", detail.checked)}
        description='Off: the user must set a new password at next sign-in.'
      >
        Permanent
      </Toggle>
    </FormModal>
  );
}
