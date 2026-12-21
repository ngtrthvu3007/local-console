import { Controller, useWatch } from "react-hook-form";
import { useNavigate, useSearchParams } from "react-router";
import Container from "@cloudscape-design/components/container";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import type { RadioGroupProps } from "@cloudscape-design/components/radio-group";
import SpaceBetween from "@cloudscape-design/components/space-between";
import TagEditor from "@cloudscape-design/components/tag-editor";
import { FormInput, FormRadioGroup } from "@shared/components/form/FormFields.tsx";
import { FormPage } from "@shared/components/form/FormPage.tsx";
import { activeTags } from "@shared/components/TagsModal.tsx";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { notifyError, notifyOutcome } from "@shared/hooks/useNotify.ts";
import { useZodForm } from "@shared/hooks/useZodForm.ts";
import {
  ENCRYPTION_TYPES,
  S3_KEY_SERVICE,
  BUCKET_NAME_MAX_LENGTH,
  BUCKET_NAME_MIN_LENGTH,
  VERSIONING_DESCRIPTION,
  VERSIONING_STATUS,
  CREATE_BUCKET_DEFAULTS,
  createBucketSchema,
  toCreateBucketInput,
} from "@localconsole/core/s3";
import { FormKeySelect } from "../../kms/components/KeySelect.tsx";
import { defaultKeyLabel } from "@localconsole/core/kms";
import { useCreateBucket } from "../hooks/useBuckets.ts";
import { SEARCH_PARAMS, s3Routes } from "@localconsole/core/s3";
import { s3BaseCrumbs } from "../routes.ts";

const ENCRYPTION_ITEMS: RadioGroupProps.RadioButtonDefinition[] = [
  { value: ENCRYPTION_TYPES.sseS3, label: "SSE-S3", description: "Keys managed by S3." },
  { value: ENCRYPTION_TYPES.sseKms, label: "SSE-KMS", description: "A KMS key you choose." },
];

const VERSIONING_ITEMS: RadioGroupProps.RadioButtonDefinition[] = [
  { value: VERSIONING_STATUS.disabled, label: "Disable" },
  { value: VERSIONING_STATUS.enabled, label: "Enable" },
];

const NAME_CONSTRAINT = `${BUCKET_NAME_MIN_LENGTH}–${BUCKET_NAME_MAX_LENGTH} characters: lowercase letters, numbers, dots and hyphens.`;

const NAME_ERROR_MESSAGES: Record<string, string> = {
  BucketAlreadyOwnedByYou: "You already have a bucket with this name.",
  BucketAlreadyExists: "This bucket name is taken.",
};

export function CreateBucket() {
  useBreadcrumbs([...s3BaseCrumbs, { text: "Create bucket", href: s3Routes.createBucket }]);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const createBucket = useCreateBucket();
  const form = useZodForm(createBucketSchema, {
    name: searchParams.get(SEARCH_PARAMS.name) ?? "",
    ...CREATE_BUCKET_DEFAULTS,
    tags: [],
    tagsValid: true,
  });
  const encryption = useWatch({ control: form.control, name: "encryption" });

  const submit = form.handleSubmit((values) => {
    const errorHeader = `Couldn't create ${values.name}`;

    createBucket.mutate(toCreateBucketInput({ ...values, tags: activeTags(values.tags) }), {
      ...notifyOutcome({
        success: `Created bucket ${values.name}`,
        errorHeader,
        then: () => navigate(s3Routes.bucket(values.name)),
      }),
      onError: (error: unknown) => {
        const message = error instanceof Error ? NAME_ERROR_MESSAGES[error.name] : undefined;

        if (message) form.setError("name", { message });
        else notifyError(error, errorHeader);
      },
    });
  });

  const tagsEditor = (
    <Controller
      control={form.control}
      name='tags'
      render={({ field }) => (
        <FormField errorText={form.formState.errors.tagsValid?.message}>
          <TagEditor
            tags={field.value}
            onChange={({ detail }) => {
              field.onChange([...detail.tags]);
              form.setValue("tagsValid", detail.valid);
            }}
          />
        </FormField>
      )}
    />
  );

  return (
    <FormPage
      title='Create bucket'
      cancelHref={s3Routes.buckets}
      actionText='Create bucket'
      loading={createBucket.isPending}
      onSubmit={submit}
    >
      <SpaceBetween size='l'>
        <Container header={<Header variant='h2'>General configuration</Header>}>
          <FormInput
            control={form.control}
            name='name'
            label='Bucket name'
            constraintText={NAME_CONSTRAINT}
            placeholder='my-uploads'
            autoFocus
          />
        </Container>
        <Container
          header={
            <Header variant='h2' description={VERSIONING_DESCRIPTION}>
              Bucket versioning
            </Header>
          }
        >
          <FormRadioGroup control={form.control} name='versioning' items={VERSIONING_ITEMS} />
        </Container>
        <Container header={<Header variant='h2'>Default encryption</Header>}>
          <SpaceBetween size='l'>
            <FormRadioGroup control={form.control} name='encryption' items={ENCRYPTION_ITEMS} />
            {encryption === ENCRYPTION_TYPES.sseKms && (
              <FormKeySelect
                control={form.control}
                name='kmsKeyId'
                label='Encryption key'
                defaultLabel={defaultKeyLabel(S3_KEY_SERVICE)}
              />
            )}
          </SpaceBetween>
        </Container>
        <Container
          header={
            <Header variant='h2' description='Optional key–value pairs.'>
              Tags
            </Header>
          }
        >
          {tagsEditor}
        </Container>
      </SpaceBetween>
    </FormPage>
  );
}
