import { useNavigate } from "react-router";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { FormInput, FormRadioGroup } from "@shared/components/form/FormFields.tsx";
import { FormPage } from "@shared/components/form/FormPage.tsx";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { notifyOutcome } from "@shared/hooks/useNotify.ts";
import { useZodForm } from "@shared/hooks/useZodForm.ts";
import {
  CLUSTER_NAME_MAX_LENGTH,
  CREATE_CLUSTER_NOTE,
  DEFAULT_ENGINE,
  ENGINE_LABELS,
  elasticacheRoutes,
  createClusterSchema,
  type CreateClusterForm,
} from "@localconsole/core/elasticache";
import { useCreateCluster } from "../hooks/useClusters.ts";
import { elasticacheBaseCrumbs } from "../routes.ts";

const NAME_CONSTRAINT = `1–${CLUSTER_NAME_MAX_LENGTH} characters: lowercase letters, numbers and hyphens. Start with a letter.`;
const INITIAL_VALUES: CreateClusterForm = { name: "", engine: DEFAULT_ENGINE };
const ENGINE_ITEMS = Object.entries(ENGINE_LABELS).map(([value, label]) => ({ value, label }));

export function CreateCluster() {
  useBreadcrumbs([
    ...elasticacheBaseCrumbs,
    { text: "Create cluster", href: elasticacheRoutes.createCluster },
  ]);
  const navigate = useNavigate();
  const createCluster = useCreateCluster();
  const form = useZodForm(createClusterSchema, INITIAL_VALUES);

  const submit = form.handleSubmit((values) =>
    createCluster.mutate(
      values,
      notifyOutcome({
        success: `Created cluster ${values.name}`,
        errorHeader: `Couldn't create ${values.name}`,
        then: () => navigate(elasticacheRoutes.cluster(values.name)),
      }),
    ),
  );

  return (
    <FormPage
      title='Create cluster'
      cancelHref={elasticacheRoutes.clusters}
      actionText='Create cluster'
      loading={createCluster.isPending}
      onSubmit={submit}
    >
      <Container
        header={
          <Header variant='h2' description={CREATE_CLUSTER_NOTE}>
            Cluster settings
          </Header>
        }
      >
        <SpaceBetween size='l'>
          <FormInput
            control={form.control}
            name='name'
            label='Name'
            constraintText={NAME_CONSTRAINT}
            placeholder='app-cache'
            autoFocus
          />
          <FormRadioGroup
            control={form.control}
            name='engine'
            label='Engine'
            description='Floci always runs Valkey 8. The engine is a label only.'
            items={ENGINE_ITEMS}
          />
        </SpaceBetween>
      </Container>
    </FormPage>
  );
}
