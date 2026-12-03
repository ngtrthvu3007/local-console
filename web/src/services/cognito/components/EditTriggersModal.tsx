import type { UserPoolType } from "@aws-sdk/client-cognito-identity-provider";
import Alert from "@cloudscape-design/components/alert";
import type { SelectProps } from "@cloudscape-design/components/select";
import { FormSelect } from "@shared/components/form/FormFields.tsx";
import { FormModal } from "@shared/components/form/FormModal.tsx";
import { errorMessage, isArnOrQualified } from "@localconsole/core/shared";
import { notifySuccess } from "@shared/hooks/useNotify.ts";
import { useZodForm } from "@shared/hooks/useZodForm.ts";
import { functionNameOfArn } from "@localconsole/core/lambda";
import { useFunctions } from "../../lambda/hooks/useFunctions.ts";
import { useUpdateUserPool } from "../hooks/usePools.ts";
import {
  triggersSchema,
  LAMBDA_TRIGGERS,
  functionOptionArns,
  toLambdaConfig,
  triggerSelectionOf,
} from "@localconsole/core/cognito";

const NONE_OPTION: SelectProps.Option = { value: "", label: "None" };
const MISSING_SUFFIX = " (not found)";

interface Props {
  pool: UserPoolType;
  poolId: string;
  onDismiss: () => void;
}

export function EditTriggersModal({ pool, poolId, onDismiss }: Props) {
  const functions = useFunctions();
  const update = useUpdateUserPool(poolId);
  const initial = triggerSelectionOf(pool.LambdaConfig);
  const form = useZodForm(triggersSchema, initial);

  const functionArns = (functions.data ?? []).flatMap(({ FunctionArn }) =>
    FunctionArn ? [FunctionArn] : [],
  );

  // A version / alias ARN of an existing function isn't "not found"; decide only once loading is done
  const optionOf = (arn: string): SelectProps.Option => {
    const isListed = functionArns.includes(arn);
    const isMissing =
      functions.isSuccess &&
      !functionArns.some((functionArn) => isArnOrQualified(arn, functionArn));

    return {
      value: arn,
      label: `${functionNameOfArn(arn)}${isMissing ? MISSING_SUFFIX : ""}`,
      description: isListed ? undefined : arn,
    };
  };

  // Keep the original ARN as an option so Save doesn't silently remove the trigger
  const optionsOf = (currentArn: string) => [
    NONE_OPTION,
    ...functionOptionArns(functionArns, currentArn).map(optionOf),
  ];

  const submit = form.handleSubmit((values) =>
    // Keys outside the form (custom sender, KMSKeyID…) come from the latest Describe, not the cache
    update.mutate((fresh) => ({ LambdaConfig: toLambdaConfig(fresh.LambdaConfig, values) }), {
      onSuccess: () => {
        notifySuccess("Saved Lambda triggers");
        onDismiss();
      },
    }),
  );

  return (
    <FormModal
      header='Edit Lambda triggers'
      actionText='Save'
      loading={update.isPending}
      onSubmit={submit}
      onDismiss={onDismiss}
    >
      {update.isError && <Alert type='error'>{errorMessage(update.error)}</Alert>}
      {LAMBDA_TRIGGERS.map(({ key, label }) => (
        <FormSelect
          key={key}
          control={form.control}
          name={key}
          label={label}
          options={optionsOf(initial[key])}
        />
      ))}
    </FormModal>
  );
}
