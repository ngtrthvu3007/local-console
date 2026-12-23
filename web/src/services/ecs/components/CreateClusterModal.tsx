import { useNavigate } from "react-router";
import { FormInput, FormModal } from "@shared/components/form";
import { notifyOutcome, useZodForm } from "@shared/hooks";
import { RESOURCE_NAME_RULE, createClusterSchema, ecsRoutes } from "@localconsole/core/ecs";
import { useCreateCluster } from "../hooks/useClusters.ts";

export function CreateClusterModal({ onDismiss }: { onDismiss: () => void }) {
  const navigate = useNavigate();
  const createCluster = useCreateCluster();
  const form = useZodForm(createClusterSchema, { name: "" });

  const submit = form.handleSubmit(({ name }) =>
    createCluster.mutate(
      name,
      notifyOutcome({
        success: `Created cluster ${name}`,
        errorHeader: `Couldn't create ${name}`,
        then: () => navigate(ecsRoutes.cluster(name)),
      }),
    ),
  );

  return (
    <FormModal
      header='Create cluster'
      actionText='Create cluster'
      loading={createCluster.isPending}
      onSubmit={submit}
      onDismiss={onDismiss}
    >
      <FormInput
        control={form.control}
        name='name'
        label='Cluster name'
        constraintText={RESOURCE_NAME_RULE}
        placeholder='app-cluster'
        autoFocus
      />
    </FormModal>
  );
}
