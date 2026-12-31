import { useMemo } from "react";
import { Controller } from "react-hook-form";
import type { UserPoolType } from "@aws-sdk/client-cognito-identity-provider";
import Alert from "@cloudscape-design/components/alert";
import Button from "@cloudscape-design/components/button";
import FormField from "@cloudscape-design/components/form-field";
import { FormCheckbox, FormInput, FormModal, KeyValueEditor } from "@shared/components/form";
import { notifySuccess, useFollow, useZodForm } from "@shared/hooks";
import { errorMessage } from "@localconsole/core/shared";
import { useCreateUser } from "../hooks/useUsers.ts";
import { mailboxHref } from "../routes.ts";
import {
  CREATE_USER_DEFAULTS,
  NO_INVITATION_NOTE,
  TEMPORARY_PASSWORD_NOTE,
  createUserSchema,
  signsInWithEmail,
} from "@localconsole/core/cognito";
import { SMS_NUMBER_NOTE } from "@localconsole/core/sns";

interface Props {
  pool: UserPoolType;
  poolId: string;
  onDismiss: () => void;
}

export function CreateUserModal({ pool, poolId, onDismiss }: Props) {
  const signInWithEmail = signsInWithEmail(pool);
  const follow = useFollow();
  const createUser = useCreateUser(poolId, signInWithEmail);
  const schema = useMemo(() => createUserSchema(pool), [pool]);
  const form = useZodForm(schema, CREATE_USER_DEFAULTS);

  const submit = form.handleSubmit((values) =>
    createUser.mutate(values, {
      onSuccess: (user) => {
        notifySuccess(
          `Created user ${user.Username ?? values.email}`,
          values.inviteEmail && (
            <Button href={mailboxHref(values.email)} onFollow={follow}>
              View emails
            </Button>
          ),
        );

        onDismiss();
      },
    }),
  );

  return (
    <FormModal
      header='Create user'
      size='large'
      actionText='Create user'
      loading={createUser.isPending}
      onSubmit={submit}
      onDismiss={onDismiss}
    >
      {createUser.isError && <Alert type='error'>{errorMessage(createUser.error)}</Alert>}
      {!signInWithEmail && (
        <FormInput
          control={form.control}
          name='username'
          label='Username'
          placeholder='jane'
          autoFocus
        />
      )}
      <FormInput
        control={form.control}
        name='email'
        label='Email'
        placeholder='jane@example.com'
        autoFocus={signInWithEmail}
      />
      <FormCheckbox control={form.control} name='emailVerified' text='Mark email as verified' />
      <FormInput
        control={form.control}
        name='phone'
        label='Phone number'
        description={SMS_NUMBER_NOTE}
        placeholder='+84901234567'
      />
      <FormInput
        control={form.control}
        name='temporaryPassword'
        label='Temporary password'
        description={TEMPORARY_PASSWORD_NOTE}
        type='password'
      />
      <FormField
        label='Attributes - optional'
        description='Attributes of this pool, like given_name or custom:role.'
        stretch
      >
        <Controller
          control={form.control}
          name='attributes'
          render={({ field, formState }) => (
            <KeyValueEditor
              items={field.value}
              onChange={field.onChange}
              itemLabel='attribute'
              keyError={(index) => formState.errors.attributes?.[index]?.key?.message}
            />
          )}
        />
      </FormField>
      <FormCheckbox
        control={form.control}
        name='inviteEmail'
        label='Send invitation'
        text='Email'
        description={NO_INVITATION_NOTE}
      />
      <FormCheckbox control={form.control} name='inviteSms' text='SMS' />
    </FormModal>
  );
}
