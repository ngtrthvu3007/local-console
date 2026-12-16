import { useState } from "react";
import Button from "@cloudscape-design/components/button";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import type { EventSourceMappingConfiguration } from "@aws-sdk/client-lambda";
import { FormCheckbox, FormInput, FormSelect } from "@shared/components/form/FormFields.tsx";
import { FormModal } from "@shared/components/form/FormModal.tsx";
import { EmptyState } from "@shared/components/TableStates.tsx";
import { NOT_AVAILABLE } from "@localconsole/core/shared";
import { useFollow } from "@shared/hooks/useFollow.ts";
import { notifyOutcome } from "@shared/hooks/useNotify.ts";
import { useZodForm } from "@shared/hooks/useZodForm.ts";
import {
  STARTING_POSITION_OPTIONS,
  STARTING_POSITIONS,
  STREAM_BATCH_SIZE,
  STREAM_TRIGGER_DEFAULTS,
  type StartingPosition,
  type MappingSource,
  streamTriggerSchema,
  FUNCTION_TABS,
  lambdaRoutes,
} from "@localconsole/core/lambda";
import {
  useAddStreamTrigger,
  useFunctionOptions,
  useStreamTriggers,
} from "../hooks/useTriggers.ts";
import { FunctionTriggersTable, TRIGGER_COLUMNS } from "./FunctionTriggersTable.tsx";
import { MappingOptionsFields } from "./MappingOptionsFields.tsx";

const startingPositionText = (mapping: EventSourceMappingConfiguration) =>
  STARTING_POSITIONS[mapping.StartingPosition as StartingPosition] ?? NOT_AVAILABLE;

const COMPACT_COLUMNS = [TRIGGER_COLUMNS.function, TRIGGER_COLUMNS.state];
const COLUMNS = [
  ...COMPACT_COLUMNS,
  TRIGGER_COLUMNS.batchSize,
  { id: "starting-position", header: "Starting position", cell: startingPositionText },
];

export function ViewFunctionButton({ functionName }: { functionName: string }) {
  const follow = useFollow();
  return (
    <Button href={lambdaRoutes.function(functionName, FUNCTION_TABS.triggers)} onFollow={follow}>
      View function
    </Button>
  );
}

interface ModalProps {
  source: Exclude<MappingSource, "sqs">;
  sourceName: string;
  streamArn: string;
  runsWhen: string; // vd: "items in orders change"
  onDismiss: () => void;
}

function StreamTriggerModal({ source, sourceName, streamArn, runsWhen, onDismiss }: ModalProps) {
  const addTrigger = useAddStreamTrigger(streamArn);
  const form = useZodForm(streamTriggerSchema, STREAM_TRIGGER_DEFAULTS);
  const functionOptions = useFunctionOptions(useStreamTriggers(streamArn).data);

  const submit = form.handleSubmit((values) =>
    addTrigger.mutate(
      values,
      notifyOutcome({
        success: `${values.functionName} now runs when ${runsWhen}`,
        successAction: <ViewFunctionButton functionName={values.functionName} />,
        errorHeader: "Couldn't add the trigger",
        then: onDismiss,
      }),
    ),
  );

  return (
    <FormModal
      header={`Add Lambda trigger to ${sourceName}`}
      actionText='Add'
      loading={addTrigger.isPending}
      onSubmit={submit}
      onDismiss={onDismiss}
    >
      <FormSelect
        control={form.control}
        name='functionName'
        label='Function'
        placeholder='Choose a function'
        options={functionOptions}
      />
      <ColumnLayout columns={2}>
        <FormSelect
          control={form.control}
          name='startingPosition'
          label='Starting position'
          options={STARTING_POSITION_OPTIONS}
        />
        <FormInput
          control={form.control}
          name='batchSize'
          label='Batch size'
          constraintText={`${STREAM_BATCH_SIZE.min}–${STREAM_BATCH_SIZE.max} records per invocation.`}
        />
      </ColumnLayout>
      <MappingOptionsFields form={form} source={source} />
      <FormCheckbox control={form.control} name='enabled' text='Enable trigger' />
    </FormModal>
  );
}

interface TableOptions extends Omit<ModalProps, "onDismiss"> {
  description: string;
  compact: boolean;
}

export function StreamTriggersTable({ description, compact, ...modalProps }: TableOptions) {
  const triggers = useStreamTriggers(modalProps.streamArn);
  const [adding, setAdding] = useState(false);
  const add = () => setAdding(true);

  return (
    <>
      <FunctionTriggersTable
        triggers={triggers}
        columns={compact ? COMPACT_COLUMNS : COLUMNS}
        compact={compact}
        description={triggers.data?.length === 0 ? "No Lambda reads this stream yet." : description}
        empty={
          <EmptyState
            title='No Lambda triggers'
            action={<Button onClick={add}>Add trigger</Button>}
          />
        }
        addAction={{ onClick: add }}
      />
      {adding && <StreamTriggerModal {...modalProps} onDismiss={() => setAdding(false)} />}
    </>
  );
}
