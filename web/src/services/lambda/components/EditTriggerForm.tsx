import Container from "@cloudscape-design/components/container";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { FormInput, FormPage } from "@shared/components/form";
import { useZodForm } from "@shared/hooks";
import {
  SQS_BATCH_SIZE,
  STREAM_BATCH_SIZE,
  fromMapping,
  type MappingOptions,
  editTriggerSchema,
  type TriggerRow,
} from "@localconsole/core/lambda";
import { MappingOptionsFields } from "./MappingOptionsFields.tsx";

interface Props {
  row: TriggerRow;
  saving: boolean;
  cancelHref: string;
  onSave: (values: { batchSize: number; options: MappingOptions }) => void;
}

// Source and starting position can't change: AWS doesn't allow it
export function EditTriggerForm({ row, saving, cancelHref, onSave }: Props) {
  const source = row.source === "sqs" || row.source === "kinesis" ? row.source : "dynamodb";
  const limits = source === "sqs" ? SQS_BATCH_SIZE : STREAM_BATCH_SIZE;
  const form = useZodForm(editTriggerSchema(source), {
    batchSize: String(row.mapping?.BatchSize ?? limits.default),
    ...fromMapping(row.mapping ?? {}),
  });

  return (
    <FormPage
      title={`Edit trigger for ${row.resource}`}
      cancelHref={cancelHref}
      actionText='Save'
      loading={saving}
      onSubmit={form.handleSubmit((values) =>
        onSave({ batchSize: values.batchSize, options: values }),
      )}
    >
      <Container>
        <SpaceBetween size='m'>
          <FormInput
            control={form.control}
            name='batchSize'
            label='Batch size'
            constraintText={`${limits.min}–${limits.max} per invocation.`}
          />
          <MappingOptionsFields form={form} source={source} />
        </SpaceBetween>
      </Container>
    </FormPage>
  );
}
