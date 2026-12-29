import { useEffect } from "react";
import Alert from "@cloudscape-design/components/alert";
import Button from "@cloudscape-design/components/button";
import KeyValuePairs from "@cloudscape-design/components/key-value-pairs";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { useWatch } from "react-hook-form";
import { ResponsiveActions } from "@shared/components";
import { FormModal, FormValueEditor } from "@shared/components/form";
import { SHORT_EDITOR_HEIGHT_PX } from "@shared/constants.ts";
import { useZodForm } from "@shared/hooks";
import { errorMessage, NOT_AVAILABLE } from "@localconsole/core/shared";
import {
  TEMPLATE_SYNTAX_LIMIT,
  testTemplateSchema,
  usesUnsupportedSyntax,
} from "@localconsole/core/ses";
import { useRenderTemplate, useTemplate } from "../hooks/useTemplates.ts";
import { TemplateContent } from "./TemplatePanel.tsx";

const INITIAL_VALUES = { data: "{}" };

interface Props {
  name: string;
  onSend: (data: string) => void;
  onDismiss: () => void;
}

export function TestTemplateModal({ name, onSend, onDismiss }: Props) {
  const template = useTemplate(name);
  const render = useRenderTemplate(name);
  const form = useZodForm(testTemplateSchema, INITIAL_VALUES);

  const editedData = useWatch({ control: form.control, name: "data" });

  // The preview must match what Send with this data sends
  const { reset } = render;
  useEffect(() => reset(), [editedData, reset]);

  const showRendered = form.handleSubmit(({ data }) => render.mutate(data));

  return (
    <FormModal
      header={`Test template ${name}`}
      actionText='Send with this data'
      size='large'
      onSubmit={form.handleSubmit(({ data }) => onSend(data))}
      onDismiss={onDismiss}
    >
      {template.data && usesUnsupportedSyntax(template.data) && (
        <Alert type='warning'>{TEMPLATE_SYNTAX_LIMIT}</Alert>
      )}
      <FormValueEditor
        control={form.control}
        name='data'
        label='Template data'
        description="Values of the template's variables, as a JSON object."
        height={SHORT_EDITOR_HEIGHT_PX}
      />
      <ResponsiveActions footer>
        <Button formAction='none' loading={render.isPending} onClick={() => showRendered()}>
          Render
        </Button>
      </ResponsiveActions>
      {render.isError && <Alert type='error'>{errorMessage(render.error)}</Alert>}
      {render.data && (
        <SpaceBetween size='m'>
          <KeyValuePairs
            items={[{ label: "Subject", value: render.data.subject ?? NOT_AVAILABLE }]}
          />
          <TemplateContent html={render.data.html} text={render.data.text} />
        </SpaceBetween>
      )}
    </FormModal>
  );
}
