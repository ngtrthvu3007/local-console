import { useEffect, useRef } from "react";
import { useNavigate, useParams } from "react-router";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Container from "@cloudscape-design/components/container";
import FormField from "@cloudscape-design/components/form-field";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { FormInput } from "@shared/components/form/FormFields.tsx";
import { pageState } from "@shared/components/PageState.tsx";
import { FormValueEditor } from "@shared/components/ValueEditor.tsx";
import { FormPage } from "@shared/components/form/FormPage.tsx";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { errorMessage } from "@localconsole/core/shared";
import { notifyInfo } from "@shared/hooks/useNotify.ts";
import { useZodForm } from "@shared/hooks/useZodForm.ts";
import {
  LOADING_EDIT_LOCK_REASON,
  STARTER_TEMPLATE,
  stackTemplateSchema,
  isStackMissing,
  editLockReason,
  isNoUpdatesError,
  cloudformationRoutes,
  EDIT_TEMPLATE_NOTE,
  NO_CHANGES_NOTICE,
} from "@localconsole/core/cloudformation";
import { TEMPLATE_EDITOR_HEIGHT_PX } from "../constants.ts";
import {
  useDeployStack,
  useStack,
  useStackResources,
  useStackTemplate,
} from "../hooks/useStacks.ts";
import { stackCrumbs, stacksCrumbs } from "../routes.ts";

interface ViewProps {
  stack?: string;
  template: string;
  lockReason?: string;
}

function StackTemplateFormView({ stack, template, lockReason }: ViewProps) {
  const navigate = useNavigate();
  const editing = stack !== undefined;
  // Leaving mid-deploy: the hook reports the result as a flash instead of the page
  const open = useRef(true);

  useEffect(() => {
    open.current = true;

    return () => {
      open.current = false;
    };
  }, []);

  const deploy = useDeployStack(editing, () => open.current);
  const form = useZodForm(stackTemplateSchema(editing), { name: stack ?? "", template });

  const submit = form.handleSubmit((values) =>
    deploy.mutate(values, {
      onSuccess: () => navigate(cloudformationRoutes.stack(values.name)),
      onError: (error) =>
        isNoUpdatesError(error)
          ? notifyInfo(NO_CHANGES_NOTICE)
          : form.setError("template", { message: errorMessage(error) }),
    }),
  );

  return (
    <FormPage
      title={editing ? `Edit ${stack}` : "Create stack"}
      cancelHref={editing ? cloudformationRoutes.stack(stack) : cloudformationRoutes.stacks}
      actionText='Deploy'
      loading={deploy.isPending}
      disabledReason={lockReason}
      onSubmit={submit}
    >
      <Container>
        <SpaceBetween size='l'>
          {lockReason && lockReason !== LOADING_EDIT_LOCK_REASON && (
            <Alert type='warning'>{lockReason}</Alert>
          )}

          {editing ? (
            <FormField label='Stack name'>
              <Box>{stack}</Box>
            </FormField>
          ) : (
            <FormInput control={form.control} name='name' label='Stack name' autoFocus />
          )}

          <FormValueEditor
            control={form.control}
            name='template'
            label='Template (YAML)'
            language='yaml'
            height={TEMPLATE_EDITOR_HEIGHT_PX}
            description={editing ? EDIT_TEMPLATE_NOTE : undefined}
          />
        </SpaceBetween>
      </Container>
    </FormPage>
  );
}

function EditStackTemplate({ stack }: { stack: string }) {
  const template = useStackTemplate(stack);
  // Same lock as the Edit template button: users can type the URL directly
  const stackDetails = useStack(stack).data;
  const resources = useStackResources(stack, false).data;

  const state = pageState(template, {
    ready: template.data !== undefined,
    notFound: template.isError && isStackMissing(template.error),
    title: `Stack ${stack} not found`,
    backHref: cloudformationRoutes.stacks,
    backText: "View stacks",
  });

  if (state || template.data === undefined) return state;

  return (
    <StackTemplateFormView
      stack={stack}
      template={template.data}
      lockReason={editLockReason(stackDetails, resources)}
    />
  );
}

export function StackTemplateForm() {
  const { stack } = useParams();

  useBreadcrumbs(
    stack
      ? [
          ...stackCrumbs(stack),
          { text: "Edit template", href: cloudformationRoutes.editStack(stack) },
        ]
      : [...stacksCrumbs, { text: "Create stack", href: cloudformationRoutes.createStack }],
  );

  return stack ? (
    <EditStackTemplate stack={stack} />
  ) : (
    <StackTemplateFormView template={STARTER_TEMPLATE} />
  );
}
