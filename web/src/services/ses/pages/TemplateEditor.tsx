import { useWatch } from "react-hook-form";
import { useNavigate, useSearchParams } from "react-router";
import Alert from "@cloudscape-design/components/alert";
import Container from "@cloudscape-design/components/container";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { pageState } from "@shared/components";
import { FormInput, FormPage, FormValueEditor } from "@shared/components/form";
import { LeaveModal } from "@shared/components/modal";
import {
  notifyOutcome,
  skipLeaveGuard,
  useBreadcrumbs,
  useFreshRead,
  useHelpPanel,
  useLeaveGuard,
  useZodForm,
} from "@shared/hooks";
import { isNotFoundError } from "@localconsole/core/shared";
import {
  SEARCH_PARAMS,
  sesRoutes,
  TEMPLATE_SYNTAX_LIMIT,
  templateFormValues,
  templateSchema,
  toTemplateContent,
  usesUnsupportedSyntax,
  type TemplateForm,
} from "@localconsole/core/ses";
import { SesHelp } from "../help.tsx";
import { useSaveTemplate, useTemplate } from "../hooks/useTemplates.ts";
import { templatesCrumbs } from "../routes.ts";

const CREATE_TEXT = "Create template";
const NEW_TEMPLATE = templateFormValues("", {});
const SCRIPT_NOTE =
  "If a script creates this template, change it there too, or its next run overwrites your changes.";

interface EditorProps {
  initialValues: TemplateForm;
  isNew?: boolean;
}

function Editor({ initialValues, isNew = false }: EditorProps) {
  const navigate = useNavigate();
  const save = useSaveTemplate(isNew);
  const form = useZodForm(templateSchema, initialValues);
  const { control } = form;
  const typed = { ...initialValues, ...useWatch({ control }) };

  const submit = form.handleSubmit((values) =>
    save.mutate(
      values,
      notifyOutcome({
        success: `${isNew ? "Created" : "Saved"} template ${values.name}`,
        errorHeader: `Couldn't ${isNew ? "create" : "save"} template ${values.name}`,
        then: () => navigate(sesRoutes.template(values.name), skipLeaveGuard),
      }),
    ),
  );
  const leaveBlocker = useLeaveGuard(form.formState.isDirty);

  return (
    <>
      <FormPage
        title={isNew ? CREATE_TEXT : `Edit template ${initialValues.name}`}
        description={isNew ? undefined : SCRIPT_NOTE}
        cancelHref={isNew ? sesRoutes.templates : sesRoutes.template(initialValues.name)}
        actionText={isNew ? CREATE_TEXT : "Save changes"}
        loading={save.isPending}
        onSubmit={submit}
      >
        <SpaceBetween size='l'>
          {usesUnsupportedSyntax(toTemplateContent(typed)) && (
            <Alert type='warning'>{TEMPLATE_SYNTAX_LIMIT}</Alert>
          )}
          <Container>
            <SpaceBetween size='l'>
              {isNew && (
                <FormInput
                  control={control}
                  name='name'
                  label='Name'
                  placeholder='order-confirmation'
                  autoFocus
                />
              )}
              <FormInput
                control={control}
                name='subject'
                label='Subject'
                placeholder='Order {{orderId}}'
              />
              <FormValueEditor control={control} name='html' label='HTML' language='html' />
              <FormValueEditor control={control} name='text' label='Text' language='text' />
            </SpaceBetween>
          </Container>
        </SpaceBetween>
      </FormPage>
      <LeaveModal blocker={leaveBlocker}>
        Your changes to the template aren&apos;t saved and will be lost.
      </LeaveModal>
    </>
  );
}

export function CreateTemplate() {
  useBreadcrumbs([...templatesCrumbs, { text: CREATE_TEXT, href: sesRoutes.createTemplate }]);
  useHelpPanel(SesHelp);

  return <Editor isNew initialValues={NEW_TEMPLATE} />;
}

export function EditTemplate() {
  const [searchParams] = useSearchParams();
  const name = searchParams.get(SEARCH_PARAMS.template) ?? "";
  const template = useFreshRead(useTemplate(name));

  useBreadcrumbs([
    ...templatesCrumbs,
    { text: `Edit template ${name}`, href: sesRoutes.editTemplate(name) },
  ]);
  useHelpPanel(SesHelp);

  const state = pageState(template, {
    ready: Boolean(template.data),
    notFound: !name || isNotFoundError(template.error),
    title: `Template ${name} not found`,
    backHref: sesRoutes.templates,
    backText: "View templates",
  });
  if (state || !template.data) return state;

  return <Editor key={name} initialValues={templateFormValues(name, template.data)} />;
}
