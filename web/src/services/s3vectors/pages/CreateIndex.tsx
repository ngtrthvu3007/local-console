import { Controller } from "react-hook-form";
import { useNavigate, useParams } from "react-router";
import Alert from "@cloudscape-design/components/alert";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { FormInput, FormPage, FormRadioGroup, StringListField } from "@shared/components/form";
import { notifyOutcome, useBreadcrumbs, useZodForm } from "@shared/hooks";
import {
  type CreateIndexForm,
  createIndexSchema,
  DEFAULT_DIMENSION,
  DEFAULT_DISTANCE_METRIC,
  DIMENSION,
  DISTANCE_METRICS,
  INDEX_PERMANENT_NOTE,
  NON_FILTERABLE_KEYS_LIMIT,
  RESOURCE_NAME_LENGTH,
  s3vectorsRoutes,
} from "@localconsole/core/s3vectors";
import { useCreateIndex } from "../hooks/useIndexes.ts";
import { vectorBucketCrumbs } from "../routes.ts";

const NAME_CONSTRAINT = `${RESOURCE_NAME_LENGTH.min}–${RESOURCE_NAME_LENGTH.max} characters: lowercase letters, numbers, periods (.) and hyphens (-). Starts and ends with a letter or number.`;

const METRIC_ITEMS = Object.entries(DISTANCE_METRICS).map(([value, label]) => ({ value, label }));

const INITIAL_VALUES: CreateIndexForm = {
  name: "",
  dimension: String(DEFAULT_DIMENSION),
  distanceMetric: DEFAULT_DISTANCE_METRIC,
  nonFilterableKeys: [],
};

export function CreateIndex() {
  const { bucket = "" } = useParams();
  useBreadcrumbs([
    ...vectorBucketCrumbs(bucket),
    { text: "Create index", href: s3vectorsRoutes.createIndex(bucket) },
  ]);
  const navigate = useNavigate();
  const createIndex = useCreateIndex(bucket);
  const form = useZodForm(createIndexSchema, INITIAL_VALUES);

  const submit = form.handleSubmit((values) =>
    createIndex.mutate(
      values,
      notifyOutcome({
        success: `Created index ${values.name}`,
        errorHeader: `Couldn't create ${values.name}`,
        then: () => navigate(s3vectorsRoutes.index(bucket, values.name)),
      }),
    ),
  );

  return (
    <FormPage
      title='Create index'
      cancelHref={s3vectorsRoutes.bucket(bucket)}
      actionText='Create index'
      loading={createIndex.isPending}
      onSubmit={submit}
    >
      <Container header={<Header variant='h2'>Index configuration</Header>}>
        <SpaceBetween size='l'>
          <Alert type='info'>{INDEX_PERMANENT_NOTE}</Alert>
          <FormInput
            control={form.control}
            name='name'
            label='Index name'
            constraintText={NAME_CONSTRAINT}
            placeholder='products'
            autoFocus
          />
          <FormInput
            control={form.control}
            name='dimension'
            label='Dimension'
            constraintText={`${DIMENSION.min}–${DIMENSION.max}. Must match your embedding model.`}
            type='number'
          />
          <FormRadioGroup
            control={form.control}
            name='distanceMetric'
            label='Distance metric'
            items={METRIC_ITEMS}
          />
          <Controller
            control={form.control}
            name='nonFilterableKeys'
            render={({ field }) => (
              <StringListField
                items={field.value}
                onChange={field.onChange}
                errors={form.formState.errors.nonFilterableKeys}
                label='Non-filterable metadata keys - optional'
                description='For long metadata such as the original text. AWS limits how much filterable metadata a vector can have.'
                itemLabel='Key'
                itemAriaLabel='Non-filterable key'
                placeholder='text'
                addText='Add key'
                empty='No non-filterable keys.'
                maxItems={NON_FILTERABLE_KEYS_LIMIT}
              />
            )}
          />
        </SpaceBetween>
      </Container>
    </FormPage>
  );
}
