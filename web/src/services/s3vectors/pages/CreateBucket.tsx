import { useNavigate } from "react-router";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import { FormInput, FormPage } from "@shared/components/form";
import { notifyOutcome, useBreadcrumbs, useZodForm } from "@shared/hooks";
import {
  createVectorBucketSchema,
  RESOURCE_NAME_LENGTH,
  s3vectorsRoutes,
} from "@localconsole/core/s3vectors";
import { useCreateVectorBucket } from "../hooks/useVectorBuckets.ts";
import { s3vectorsBaseCrumbs } from "../routes.ts";

const NAME_CONSTRAINT = `${RESOURCE_NAME_LENGTH.min}–${RESOURCE_NAME_LENGTH.max} characters: lowercase letters, numbers and hyphens (-). Starts and ends with a letter or number.`;

export function CreateBucket() {
  useBreadcrumbs([
    ...s3vectorsBaseCrumbs,
    { text: "Create vector bucket", href: s3vectorsRoutes.createBucket },
  ]);
  const navigate = useNavigate();
  const createBucket = useCreateVectorBucket();
  const form = useZodForm(createVectorBucketSchema, { name: "" });

  const submit = form.handleSubmit(({ name }) =>
    createBucket.mutate(
      name,
      notifyOutcome({
        success: `Created vector bucket ${name}`,
        errorHeader: `Couldn't create ${name}`,
        then: () => navigate(s3vectorsRoutes.bucket(name)),
      }),
    ),
  );

  return (
    <FormPage
      title='Create vector bucket'
      cancelHref={s3vectorsRoutes.buckets}
      actionText='Create vector bucket'
      loading={createBucket.isPending}
      onSubmit={submit}
    >
      <Container header={<Header variant='h2'>Vector bucket configuration</Header>}>
        <FormInput
          control={form.control}
          name='name'
          label='Vector bucket name'
          constraintText={NAME_CONSTRAINT}
          placeholder='my-app-vectors'
          autoFocus
        />
      </Container>
    </FormPage>
  );
}
