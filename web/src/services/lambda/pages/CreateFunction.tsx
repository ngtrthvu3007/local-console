import { Controller } from "react-hook-form";
import { useNavigate } from "react-router";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import ExpandableSection from "@cloudscape-design/components/expandable-section";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { FormInput, FormSelect } from "@shared/components/form/FormFields.tsx";
import { FormPage } from "@shared/components/form/FormPage.tsx";
import { KeyValueEditor } from "@shared/components/KeyValueEditor.tsx";
import { NAME_TAKEN_ERROR } from "@shared/constants.ts";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useFollow } from "@shared/hooks/useFollow.ts";
import { notifyOutcome } from "@shared/hooks/useNotify.ts";
import { useZodForm } from "@shared/hooks/useZodForm.ts";
import {
  CODE_TEMPLATES,
  inlineLanguageOf,
  DEFAULT_RUNTIME,
  ENVIRONMENT_MAX_BYTES,
  FUNCTION_NAME_MAX_LENGTH,
  MEMORY_LIMITS_MB,
  RESOURCE_CONFLICT_ERROR,
  RUNTIME_OPTIONS,
  TIMEOUT_LIMITS_SECONDS,
  createFunctionSchema,
  functionExistsMessage,
  zipPackage,
  lambdaRoutes,
} from "@localconsole/core/lambda";
import { formatBytes } from "@localconsole/core/shared";
import { useCreateFunction } from "../hooks/useFunctions.ts";
import { useLambdaService } from "../hooks/useLambdaService.ts";
import { lambdaBaseCrumbs } from "../routes.ts";

const NAME_CONSTRAINT = `1–${FUNCTION_NAME_MAX_LENGTH} characters: letters, numbers, hyphens and underscores.`;
const MEMORY_CONSTRAINT = `${MEMORY_LIMITS_MB.min}–${MEMORY_LIMITS_MB.max} MB.`;
const TIMEOUT_CONSTRAINT = `${TIMEOUT_LIMITS_SECONDS.min}–${TIMEOUT_LIMITS_SECONDS.max} seconds.`;
const ENVIRONMENT_CONSTRAINT = `Up to ${formatBytes(ENVIRONMENT_MAX_BYTES)} in total. Keys reserved by Lambda, like AWS_REGION, aren't allowed.`;

export function CreateFunction() {
  useBreadcrumbs([
    ...lambdaBaseCrumbs,
    { text: "Create function", href: lambdaRoutes.createFunction },
  ]);
  const navigate = useNavigate();
  const follow = useFollow();
  const lambda = useLambdaService();
  const createFunction = useCreateFunction();
  const form = useZodForm(createFunctionSchema, {
    name: "",
    runtime: DEFAULT_RUNTIME,
    memory: String(MEMORY_LIMITS_MB.default),
    timeout: String(TIMEOUT_LIMITS_SECONDS.default),
    environment: [],
  });
  const nameTaken = form.formState.errors.name?.type === NAME_TAKEN_ERROR;
  const environmentError =
    form.formState.errors.environment?.root?.message ?? form.formState.errors.environment?.message;

  const rejectTakenName = (name: string) =>
    form.setError("name", { type: NAME_TAKEN_ERROR, message: functionExistsMessage(name) });

  const submit = form.handleSubmit(async ({ name, runtime, memory, timeout, environment }) => {
    if (await lambda.functionExists(name).catch(() => false)) return rejectTakenName(name);

    const template = CODE_TEMPLATES[inlineLanguageOf(runtime) ?? "javascript"];
    const notify = notifyOutcome({
      success: `Created function ${name}`,
      errorHeader: `Couldn't create ${name}`,
      then: () => navigate(lambdaRoutes.function(name)),
    });

    createFunction.mutate(
      {
        name,
        runtime,
        memory,
        timeout,
        handler: template.handler,
        zipFile: zipPackage({}, { [template.fileName]: template.code }),
        environment: environment.length
          ? Object.fromEntries(environment.map((entry) => [entry.key, entry.value]))
          : undefined,
      },
      {
        ...notify,
        onError: (error) =>
          error.name === RESOURCE_CONFLICT_ERROR ? rejectTakenName(name) : notify.onError(error),
      },
    );
  });

  const basicInformation = (
    <Container
      header={
        <Header variant='h2' description='The function starts with Hello world code.'>
          Basic information
        </Header>
      }
    >
      <SpaceBetween size='l'>
        <FormInput
          control={form.control}
          name='name'
          label='Function name'
          constraintText={NAME_CONSTRAINT}
          placeholder='my-function'
          description={
            nameTaken && (
              <Link href={lambdaRoutes.function(form.getValues("name"))} onFollow={follow}>
                Open the existing function
              </Link>
            )
          }
          autoFocus
        />
        <FormSelect
          control={form.control}
          name='runtime'
          label='Runtime'
          description='Node.js and Python, so the code can be edited on the page.'
          options={RUNTIME_OPTIONS}
        />
      </SpaceBetween>
    </Container>
  );

  const additionalSettings = (
    <ExpandableSection variant='container' headerText='Additional settings'>
      <SpaceBetween size='l'>
        <ColumnLayout columns={2}>
          <FormInput
            control={form.control}
            name='memory'
            label='Memory (MB)'
            constraintText={MEMORY_CONSTRAINT}
          />
          <FormInput
            control={form.control}
            name='timeout'
            label='Timeout (seconds)'
            constraintText={TIMEOUT_CONSTRAINT}
          />
        </ColumnLayout>
        <FormField
          label='Environment variables'
          errorText={environmentError}
          constraintText={ENVIRONMENT_CONSTRAINT}
          stretch
        >
          <Controller
            control={form.control}
            name='environment'
            render={({ field, formState }) => (
              <KeyValueEditor
                items={field.value}
                onChange={field.onChange}
                keyError={(index) => formState.errors.environment?.[index]?.key?.message}
                itemLabel='environment variable'
              />
            )}
          />
        </FormField>
      </SpaceBetween>
    </ExpandableSection>
  );

  return (
    <FormPage
      title='Create function'
      cancelHref={lambdaRoutes.functions}
      actionText='Create function'
      loading={createFunction.isPending || form.formState.isSubmitting}
      onSubmit={submit}
    >
      <SpaceBetween size='l'>
        {basicInformation}
        {additionalSettings}
      </SpaceBetween>
    </FormPage>
  );
}
