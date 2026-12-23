import Box from "@cloudscape-design/components/box";
import { CopyButton } from "@shared/components";
import { FormInput, FormModal, FormSelect, FormValueEditor } from "@shared/components/form";
import { notifyOutcome, useZodForm } from "@shared/hooks";
import {
  DEFAULT_EVENT_SOURCE,
  DELIVERY_HINT,
  SEND_EVENT_DEFAULTS,
  sendEventsSchema,
} from "@localconsole/core/eventbridge";
import { useBuses, usePutEvent } from "../hooks/useBuses.ts";
import { SHORT_EDITOR_HEIGHT_PX } from "@shared/constants.ts";

export function SendEventsModal({ onDismiss }: { onDismiss: () => void }) {
  const buses = useBuses();
  const putEvent = usePutEvent();
  const form = useZodForm(sendEventsSchema, SEND_EVENT_DEFAULTS);

  const submit = form.handleSubmit((values) =>
    putEvent.mutate(
      values,
      notifyOutcome({
        success: (eventId) => `Sent event ${eventId}`,
        successAction: (eventId) => <CopyButton text={eventId} label='Copy event ID' />,
        errorHeader: "Couldn't send the event",
      }),
    ),
  );

  // Floci returns an Event ID for a missing bus and drops the event, so only real buses are offered
  const busOptions = (buses.data ?? []).map(({ name }) => ({ value: name }));

  return (
    <FormModal
      header='Send events'
      actionText='Send'
      cancelText='Close'
      loading={putEvent.isPending}
      onSubmit={submit}
      onDismiss={onDismiss}
    >
      <Box color='text-body-secondary'>{DELIVERY_HINT}</Box>
      <FormSelect control={form.control} name='bus' label='Event bus' options={busOptions} />
      <FormInput
        control={form.control}
        name='source'
        label='Source'
        placeholder={DEFAULT_EVENT_SOURCE}
      />
      <FormInput
        control={form.control}
        name='detailType'
        label='Detail type'
        placeholder='OrderCreated'
      />
      <FormValueEditor
        control={form.control}
        name='detail'
        label='Detail'
        height={SHORT_EDITOR_HEIGHT_PX}
      />
    </FormModal>
  );
}
