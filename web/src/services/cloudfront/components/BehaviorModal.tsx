import type { CacheBehavior, DistributionConfig } from "@aws-sdk/client-cloudfront";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { FormInput, FormSelect } from "@shared/components/form/FormFields.tsx";
import { FormModal } from "@shared/components/form/FormModal.tsx";
import { notifyOutcome } from "@shared/hooks/useNotify.ts";
import { useZodForm } from "@shared/hooks/useZodForm.ts";
import {
  DEFAULT_BEHAVIOR_LABEL,
  DEFAULT_BEHAVIOR_PATH,
  behaviorsOf,
  originsOf,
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
  const otherPaths = behaviorsOf(config).flatMap(({ PathPattern }) =>
    PathPattern && PathPattern !== DEFAULT_BEHAVIOR_PATH && PathPattern !== originalPath
      ? [PathPattern]
      : [],
  );
  const firstOriginId = originsOf(config)[0]?.Id ?? "";
  const form = useZodForm(behaviorSchema(otherPaths, editingDefault), {
    path: originalPath ?? "",
    originId: behavior?.TargetOriginId ?? firstOriginId,
  });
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
            description='Floci matches behaviors in order, like CloudFront: put specific paths first.'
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
