import { Controller } from "react-hook-form";
import { useNavigate } from "react-router";
import { FormCheckbox, FormInput, FormModal, FormTiles } from "@shared/components/form";
import { notifyOutcome, useLoadedConfig, useZodForm } from "@shared/hooks";
import {
  CLIENT_NAMES_AS_IDS_NOTE,
  POOL_ID_NOTE,
  SIGN_IN_WITH,
  createPoolSchemaIn,
  CREATE_POOL_DEFAULTS,
  cognitoRoutes,
  poolIdExample,
} from "@localconsole/core/cognito";
import { useCreateUserPool } from "../hooks/usePools.ts";
import { CustomAttributesField } from "./CustomAttributesField.tsx";

const SIGN_IN_DESCRIPTION = "Can't be changed after the pool is created.";

const SIGN_IN_ITEMS = [
  { value: SIGN_IN_WITH.username, label: "Username" },
  { value: SIGN_IN_WITH.email, label: "Email" },
];

export function CreatePoolModal({ onDismiss }: { onDismiss: () => void }) {
  const navigate = useNavigate();
  const createPool = useCreateUserPool();
  const { region } = useLoadedConfig();
  const form = useZodForm(createPoolSchemaIn(region), CREATE_POOL_DEFAULTS);

  const submit = form.handleSubmit((values) =>
    createPool.mutate(
      values,
      notifyOutcome({
        success: `Created user pool ${values.name}`,
        errorHeader: `Couldn't create ${values.name}`,
        then: (poolId) => navigate(cognitoRoutes.pool(poolId)),
      }),
    ),
  );

  return (
    <FormModal
      header='Create user pool'
      actionText='Create'
      loading={createPool.isPending}
      onSubmit={submit}
      onDismiss={onDismiss}
    >
      <FormInput
        control={form.control}
        name='name'
        label='Name'
        placeholder='orders-users'
        autoFocus
      />
      <FormTiles
        control={form.control}
        name='signInWith'
        label='Sign-in with'
        description={SIGN_IN_DESCRIPTION}
        items={SIGN_IN_ITEMS}
      />
      <FormCheckbox control={form.control} name='autoVerifyEmail' text='Auto-verify email' />
      <Controller
        control={form.control}
        name='customAttributes'
        render={({ field }) => (
          <CustomAttributesField
            names={field.value}
            onChange={field.onChange}
            errors={form.formState.errors.customAttributes}
            label='Custom attributes - optional'
          />
        )}
      />
      <FormInput
        control={form.control}
        name='poolId'
        label='Pool ID - optional'
        description={POOL_ID_NOTE}
        placeholder={poolIdExample(region)}
      />
      <FormCheckbox
        control={form.control}
        name='clientNamesAsIds'
        text='Use client names as client IDs'
        description={CLIENT_NAMES_AS_IDS_NOTE}
      />
    </FormModal>
  );
}
