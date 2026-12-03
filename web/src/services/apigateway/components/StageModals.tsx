import { ConfirmModal } from "@shared/components/ConfirmModal.tsx";
import { FormInput } from "@shared/components/form/FormFields.tsx";
import { FormModal } from "@shared/components/form/FormModal.tsx";
import { notifyOutcome } from "@shared/hooks/useNotify.ts";
import { useZodForm } from "@shared/hooks/useZodForm.ts";
import {
  API_TYPES,
  API_VERSIONS,
  DEFAULT_KEY,
  stageSchema,
  type ApiType,
  type ApiVersion,
} from "@localconsole/core/apigateway";
import { useCreateStage, useDeleteStage } from "../hooks/useApiDetail.ts";

interface StageProps {
  version: ApiVersion;
  apiId: string;
  onDismiss: () => void;
}

const NAME_RULE = "Letters, numbers, hyphens (-) and underscores (_).";

export function CreateStageModal({
  version,
  apiId,
  apiType,
  existing,
  onDismiss,
}: StageProps & { apiType: ApiType; existing: readonly string[] }) {
  const createStage = useCreateStage(version, apiId);
  const form = useZodForm(stageSchema(apiType, existing), { name: "" });
  const http = apiType === API_TYPES.http;

  const submit = form.handleSubmit(({ name }) =>
    createStage.mutate(
      // HTTP APIs auto-deploy like the AWS console; Floci always runs the latest config for REST / WebSocket
      { name, autoDeploy: http },
      notifyOutcome({
        success: `Created stage ${name}`,
        errorHeader: `Couldn't create stage ${name}`,
        then: onDismiss,
      }),
    ),
  );

  return (
    <FormModal
      header='Create stage'
      actionText='Create'
      loading={createStage.isPending}
      onSubmit={submit}
      onDismiss={onDismiss}
    >
      <FormInput
        control={form.control}
        name='name'
        label='Stage name'
        constraintText={http ? `${NAME_RULE} Or ${DEFAULT_KEY}.` : NAME_RULE}
        placeholder='dev'
        autoFocus
      />
    </FormModal>
  );
}

export function DeleteStageModal({
  version,
  apiId,
  name,
  onDismiss,
  onDone,
}: StageProps & { name: string; onDone: () => void }) {
  const deleteStage = useDeleteStage(version, apiId);

  const submit = () =>
    deleteStage.mutate(
      name,
      notifyOutcome({
        success: `Deleted stage ${name}`,
        errorHeader: `Couldn't delete stage ${name}`,
        then: onDone,
      }),
    );

  return (
    <ConfirmModal
      visible
      header={`Delete stage ${name}?`}
      actionText='Delete'
      loading={deleteStage.isPending}
      onConfirm={submit}
      onDismiss={onDismiss}
    >
      {/* Floci ignores stages for v2 APIs: only REST loses its invoke URLs */}
      {version === API_VERSIONS.rest && "Its invoke URLs stop working."}
    </ConfirmModal>
  );
}
