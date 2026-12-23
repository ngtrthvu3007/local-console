import { useZodForm } from "@shared/hooks/useZodForm.ts";
import { QueueOptionFields } from "../../lambda/components/MappingOptionsFields.tsx";
import { SourceTriggerModal } from "../../lambda/components/SourceTriggerModal.tsx";
import { useAddQueueTrigger, useQueueTriggers } from "../hooks/useQueueTriggers.ts";
import { type Queue, QUEUE_TRIGGER_DEFAULTS, queueTriggerSchema } from "@localconsole/core/sqs";

export function AddTriggerModal({ queue, onDismiss }: { queue: Queue; onDismiss: () => void }) {
  const form = useZodForm(queueTriggerSchema, { ...QUEUE_TRIGGER_DEFAULTS, functionName: "" });

  return (
    <SourceTriggerModal
      form={form}
      addTrigger={useAddQueueTrigger(queue)}
      triggers={useQueueTriggers(queue).data}
      sourceName={queue.name}
      runsWhen={`messages arrive in ${queue.name}`}
      onDismiss={onDismiss}
    >
      <QueueOptionFields form={form} />
    </SourceTriggerModal>
  );
}
