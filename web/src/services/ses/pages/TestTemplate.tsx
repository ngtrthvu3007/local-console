import { useEffect, useState } from "react";
import { useWatch } from "react-hook-form";
import { useSearchParams } from "react-router";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import Grid, { type GridProps } from "@cloudscape-design/components/grid";
import Header from "@cloudscape-design/components/header";
import KeyValuePairs from "@cloudscape-design/components/key-value-pairs";
import SpaceBetween from "@cloudscape-design/components/space-between";
import type { EmailTemplateContent } from "@aws-sdk/client-sesv2";
import { pageState } from "@shared/components";
import { FormPage, FormValueEditor } from "@shared/components/form";
import { SHORT_EDITOR_HEIGHT_PX } from "@shared/constants.ts";
import { useBreadcrumbs, useHelpPanel, useZodForm } from "@shared/hooks";
import { errorMessage, isNotFoundError, NOT_AVAILABLE } from "@localconsole/core/shared";
import {
  SEARCH_PARAMS,
  sesRoutes,
  TEMPLATE_SYNTAX_LIMIT,
  testTemplateSchema,
  usesUnsupportedSyntax,
} from "@localconsole/core/ses";
import { SendEmailModal } from "../components/SendEmailModal.tsx";
import { TemplateContent } from "../components/TemplatePanel.tsx";
import { SesHelp } from "../help.tsx";
import { useVerifiedSenders } from "../hooks/useIdentities.ts";
import { useRenderTemplate, useTemplate } from "../hooks/useTemplates.ts";
import { templatesCrumbs } from "../routes.ts";

const INITIAL_VALUES = { data: "{}" };
// Wide enough for a 600 px email beside the data
const DATA_AND_PREVIEW: GridProps.ElementDefinition[] = [
  { colspan: { default: 12, s: 4 } },
  { colspan: { default: 12, s: 8 } },
];

interface ViewProps {
  name: string;
  content: EmailTemplateContent;
}

function TestTemplateView({ name, content }: ViewProps) {
  const [firstSender = ""] = useVerifiedSenders();
  const [sendingData, setSendingData] = useState<string>();
  const render = useRenderTemplate(name);
  const form = useZodForm(testTemplateSchema, INITIAL_VALUES);
  const editedData = useWatch({ control: form.control, name: "data" });

  // The preview must match what Send with this data sends
  const { reset } = render;
  useEffect(() => reset(), [editedData, reset]);

  const showRendered = form.handleSubmit(({ data }) => render.mutate(data));

  return (
    <>
      <FormPage
        title={`Test template ${name}`}
        actionText='Send with this data'
        cancelHref={sesRoutes.templates}
        onSubmit={form.handleSubmit(({ data }) => setSendingData(data))}
      >
        <SpaceBetween size='l'>
          {usesUnsupportedSyntax(content) && <Alert type='warning'>{TEMPLATE_SYNTAX_LIMIT}</Alert>}
          <Grid gridDefinition={DATA_AND_PREVIEW}>
            <Container
              header={
                <Header
                  variant='h2'
                  actions={
                    <Button
                      formAction='none'
                      loading={render.isPending}
                      onClick={() => showRendered()}
                    >
                      Render
                    </Button>
                  }
                >
                  Data
                </Header>
              }
            >
              <FormValueEditor
                control={form.control}
                name='data'
                label='Template data'
                description="Values of the template's variables, as a JSON object."
                height={SHORT_EDITOR_HEIGHT_PX}
              />
            </Container>
            <Container header={<Header variant='h2'>Preview</Header>}>
              {render.isError && <Alert type='error'>{errorMessage(render.error)}</Alert>}
              {render.data && (
                <SpaceBetween size='m'>
                  <KeyValuePairs
                    items={[{ label: "Subject", value: render.data.subject ?? NOT_AVAILABLE }]}
                  />
                  <TemplateContent html={render.data.html} text={render.data.text} />
                </SpaceBetween>
              )}
              {!render.isError && !render.data && (
                <Box color='text-body-secondary'>Choose Render to see the email.</Box>
              )}
            </Container>
          </Grid>
        </SpaceBetween>
      </FormPage>
      {/* Outside the form: React sends a modal's submit event up to the form that renders it */}
      {sendingData !== undefined && (
        <SendEmailModal
          from={firstSender}
          template={{ name, data: sendingData }}
          onDismiss={() => setSendingData(undefined)}
        />
      )}
    </>
  );
}

export function TestTemplate() {
  const [searchParams] = useSearchParams();
  const name = searchParams.get(SEARCH_PARAMS.template) ?? "";
  const template = useTemplate(name);

  useBreadcrumbs([
    ...templatesCrumbs,
    { text: `Test template ${name}`, href: sesRoutes.testTemplate(name) },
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

  return <TestTemplateView key={name} name={name} content={template.data} />;
}
