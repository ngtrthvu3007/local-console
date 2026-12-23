import { useState } from "react";
import Button from "@cloudscape-design/components/button";
import type { EventSourceMappingConfiguration } from "@aws-sdk/client-lambda";
import { EmptyState } from "@shared/components/TableStates.tsx";
import { NOT_AVAILABLE } from "@localconsole/core/shared";
import { useZodForm } from "@shared/hooks/useZodForm.ts";
import {
  STARTING_POSITIONS,
  STREAM_TRIGGER_DEFAULTS,
  type StartingPosition,
  type MappingSource,
  streamTriggerSchema,
} from "@localconsole/core/lambda";
import { useAddStreamTrigger, useStreamTriggers } from "../hooks/useTriggers.ts";
import { FunctionTriggersTable, TRIGGER_COLUMNS } from "./FunctionTriggersTable.tsx";
import { StreamOptionFields } from "./MappingOptionsFields.tsx";
import { SourceTriggerModal } from "./SourceTriggerModal.tsx";

const startingPositionText = (mapping: EventSourceMappingConfiguration) =>
  STARTING_POSITIONS[mapping.StartingPosition as StartingPosition] ?? NOT_AVAILABLE;

const COMPACT_COLUMNS = [TRIGGER_COLUMNS.function, TRIGGER_COLUMNS.state];
const COLUMNS = [
  ...COMPACT_COLUMNS,
  TRIGGER_COLUMNS.batchSize,
  { id: "starting-position", header: "Starting position", cell: startingPositionText },
];

interface ModalProps {
  source: Exclude<MappingSource, "sqs">;
  sourceName: string;
  streamArn: string;
  runsWhen: string;
  onDismiss: () => void;
}

function StreamTriggerModal({ source, streamArn, ...modalProps }: ModalProps) {
  const form = useZodForm(streamTriggerSchema, STREAM_TRIGGER_DEFAULTS);

  return (
    <SourceTriggerModal
      {...modalProps}
      form={form}
      addTrigger={useAddStreamTrigger(streamArn)}
      triggers={useStreamTriggers(streamArn).data}
    >
      <StreamOptionFields form={form} source={source} />
    </SourceTriggerModal>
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
        onAdd={add}
      />
      {adding && <StreamTriggerModal {...modalProps} onDismiss={() => setAdding(false)} />}
    </>
  );
}
