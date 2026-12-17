import type { CacheBehavior, DistributionConfig } from "@aws-sdk/client-cloudfront";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { FormInput, FormSelect } from "@shared/components/form/FormFields.tsx";
import { FormModal } from "@shared/components/form/FormModal.tsx";
import { notifyOutcome } from "@shared/hooks/useNotify.ts";
import { useZodForm } from "@shared/hooks/useZodForm.ts";
import {
  BEHAVIOR_ORDER_NOTE,
  DEFAULT_BEHAVIOR_LABEL,
  DEFAULT_BEHAVIOR_PATH,
  firstOriginId,
  originsOf,
  otherBehaviorPaths,
  withBehavior,
  behaviorSchema,
} from "@localconsole/core/cloudfront";
import { useUpdateDistribution } from "../hooks/useDistributions.ts";

interface Props {
  distributionId: string;
  config: DistributionConfig;
  behavior?: CacheBehavior;
  onDismiss: () => void;
}

export function BehaviorModal({ distributionId, config, behavior, onDismiss }: Props) {
  const update = useUpdateDistribution(distributionId);
  const originalPath = behavior?.PathPattern;
  const editingDefault = originalPath === DEFAULT_BEHAVIOR_PATH;
  const form = useZodForm(
    behaviorSchema(otherBehaviorPaths(config, originalPath), editingDefault),
    {
      path: originalPath ?? "",
      originId: behavior?.TargetOriginId ?? firstOriginId(config),
    },
  );
  const name = editingDefault ? DEFAULT_BEHAVIOR_LABEL : originalPath;

  const submit = form.handleSubmit(({ path, originId }) =>
    update.mutate(
      (latest) => withBehavior(latest, { originalPath, path, originId }),
      notifyOutcome({
        success: `Saved behavior ${editingDefault ? DEFAULT_BEHAVIOR_LABEL : path}`,
        errorHeader: "Couldn't save behavior",
        then: onDismiss,
      }),
    ),
  );

  return (
    <FormModal
      header={behavior ? `Edit behavior ${name}` : "Create behavior"}
      actionText={behavior ? "Save" : "Create behavior"}
      loading={update.isPending}
      onSubmit={submit}
      onDismiss={onDismiss}
    >
      <SpaceBetween size='m'>
        {!editingDefault && (
          <FormInput
            control={form.control}
            name='path'
            label='Path pattern'
            placeholder='/api/*'
            description={BEHAVIOR_ORDER_NOTE}
            autoFocus
          />
        )}
        <FormSelect
          control={form.control}
          name='originId'
          label='Origin'
          options={originsOf(config).map(({ Id = "" }) => ({ value: Id }))}
        />
      </SpaceBetween>
    </FormModal>
  );
}
