import { FormInput, FormModal, FormTextarea } from "@shared/components/form";
import { notifyOutcome, useZodForm } from "@shared/hooks";
import {
  STREAM_NAME_RULE,
  TEST_EVENT_DEFAULTS,
  TEXT,
  testEventSchema,
} from "@localconsole/core/logs";
import { useSendTestEvent } from "../hooks/useLogStreams.ts";

export function SendTestEventModal({ group, onDismiss }: { group: string; onDismiss: () => void }) {
  const sendEvent = useSendTestEvent(group);
  const form = useZodForm(testEventSchema, TEST_EVENT_DEFAULTS);

  const submit = form.handleSubmit((values) =>
    sendEvent.mutate(
      values,
      notifyOutcome({
        success: `Sent a test event to ${values.stream}`,
        errorHeader: `Couldn't send the test event`,
        then: onDismiss,
      }),
    ),
  );

  return (
    <FormModal
      header='Send test event'
      actionText='Send'
      loading={sendEvent.isPending}
      onSubmit={submit}
      onDismiss={onDismiss}
    >
      <FormInput
        control={form.control}
        name='stream'
        label='Log stream'
        placeholder='local-test'
        description='Created if it does not exist.'
        constraintText={STREAM_NAME_RULE}
      />
      <FormTextarea
        control={form.control}
        name='message'
        label='Message'
        constraintText={TEXT.testEvent}
        placeholder='ERROR something failed'
      />
    </FormModal>
  );
}
