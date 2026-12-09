import { useNavigate, useParams } from "react-router";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { FormInput } from "@shared/components/form/FormFields.tsx";
import { FormPage } from "@shared/components/form/FormPage.tsx";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { notifyOutcome } from "@shared/hooks/useNotify.ts";
import { useZodForm } from "@shared/hooks/useZodForm.ts";
import { NetworkFields } from "../components/NetworkFields.tsx";
import { TaskDefinitionFields } from "../components/TaskDefinitionFields.tsx";
import {
  DESIRED_COUNT,
  RESOURCE_NAME_RULE,
  serviceSchema,
  ecsRoutes,
} from "@localconsole/core/ecs";
import { useCreateService } from "../hooks/useServices.ts";
import { clusterCrumbs } from "../routes.ts";

const NETWORK_NAMES = { subnets: "subnets", securityGroups: "securityGroups" } as const;
const DEFINITION_NAMES = { family: "family", revision: "revision" } as const;

export function CreateService() {
  const { cluster = "" } = useParams();
  const navigate = useNavigate();
  const createService = useCreateService(cluster);
  const form = useZodForm(serviceSchema, {
    name: "",
    family: "",
    revision: "",
    desiredCount: String(DESIRED_COUNT.default),
    subnets: [],
    securityGroups: [],
  });

  useBreadcrumbs([
    ...clusterCrumbs(cluster),
    { text: "Create service", href: ecsRoutes.createService(cluster) },
  ]);

  const submit = form.handleSubmit((values) =>
    createService.mutate(
      values,
      notifyOutcome({
        success: `Created service ${values.name}`,
        errorHeader: `Couldn't create ${values.name}`,
        then: (name) => navigate(ecsRoutes.service(cluster, name)),
      }),
    ),
  );

  return (
    <FormPage
      title='Create service'
      description={`Keeps a number of tasks running on ${cluster} (Fargate) and replaces the ones that stop.`}
      cancelHref={ecsRoutes.cluster(cluster)}
      actionText='Create service'
      loading={createService.isPending}
      onSubmit={submit}
    >
      <SpaceBetween size='l'>
        <Container header={<Header variant='h2'>Service</Header>}>
          <SpaceBetween size='l'>
            <FormInput
              control={form.control}
              name='name'
              label='Service name'
              constraintText={RESOURCE_NAME_RULE}
              placeholder='api'
            />
            <TaskDefinitionFields
              control={form.control}
              names={DEFINITION_NAMES}
              description='The service replaces any task that stops. The sample task definition exits at once, so use a long-running command.'
            />
            <FormInput control={form.control} name='desiredCount' label='Desired tasks' />
          </SpaceBetween>
        </Container>
        <Container header={<Header variant='h2'>Networking</Header>}>
          <SpaceBetween size='l'>
            <NetworkFields control={form.control} names={NETWORK_NAMES} />
          </SpaceBetween>
        </Container>
      </SpaceBetween>
    </FormPage>
  );
}
