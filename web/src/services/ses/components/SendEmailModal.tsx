import Button from "@cloudscape-design/components/button";
import KeyValuePairs from "@cloudscape-design/components/key-value-pairs";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { useWatch } from "react-hook-form";
import {
  FormAutosuggest,
  FormInput,
  FormModal,
  FormRadioGroup,
  FormSelect,
  FormTextarea,
} from "@shared/components/form";
import { notifyOutcome, useFollow, useZodForm } from "@shared/hooks";
import {
  CUSTOM_RECIPIENT,
  EVENTS_NEED_DESTINATION_NOTE,
  recipientOf,
  SCENARIO_LABELS,
  sesRoutes,
  type TestEmailForm,
  testEmailSchema,
} from "@localconsole/core/ses";
import { useConfigurationSets } from "../hooks/useConfigurationSets.ts";
import { useVerifiedSenders } from "../hooks/useIdentities.ts";
import { useSendEmail } from "../hooks/useMailbox.ts";

const IDENTITY_DEFAULT = { value: "", label: "Identity's default" };
const SCENARIO_ITEMS = Object.entries(SCENARIO_LABELS).map(([value, label]) => ({ value, label }));

const INITIAL_VALUES: Omit<TestEmailForm, "from"> = {
  scenario: "success",
  to: "",
  configurationSet: IDENTITY_DEFAULT.value,
  subject: "Test email",
  body: "Sent from Local Console.",
};

function OpenEmailButton({ id }: { id: string }) {
  const follow = useFollow();
  return (
    <Button href={sesRoutes.email(id)} onFollow={follow}>
      Open in Mailbox
    </Button>
  );
}

interface Props {
  from: string;
  // Replaces the subject and body
  template?: { name: string; data: string };
  onDismiss: () => void;
}

export function SendEmailModal({ from, template, onDismiss }: Props) {
  const senders = useVerifiedSenders();
  const sets = useConfigurationSets();
  const sendEmail = useSendEmail();
  const form = useZodForm(testEmailSchema, { ...INITIAL_VALUES, from });
  const scenario = useWatch({ control: form.control, name: "scenario" });

  const submit = form.handleSubmit((values) => {
    const to = recipientOf(values);
    sendEmail.mutate(
      {
        from: values.from,
        to,
        configurationSet: values.configurationSet || undefined,
        content: template
          ? { template: template.name, data: template.data }
          : { subject: values.subject, body: values.body },
      },
      notifyOutcome({
        success: `Sent a test email to ${to}`,
        successAction: (id) => id && <OpenEmailButton id={id} />,
        errorHeader: "Couldn't send the test email",
        then: onDismiss,
      }),
    );
  });

  return (
    <FormModal
      header='Send test email'
      actionText='Send'
      loading={sendEmail.isPending}
      onSubmit={submit}
      onDismiss={onDismiss}
    >
      <FormAutosuggest
        control={form.control}
        name='from'
        label='From'
        options={senders.map((value) => ({ value }))}
        enteredTextLabel={(value) => `Use: ${value}`}
      />
      <FormRadioGroup
        control={form.control}
        name='scenario'
        label='Scenario'
        items={SCENARIO_ITEMS}
      />
      {scenario === CUSTOM_RECIPIENT && (
        <FormInput control={form.control} name='to' label='To' placeholder='user@example.com' />
      )}
      {template ? (
        <KeyValuePairs items={[{ label: "Template", value: template.name }]} />
      ) : (
        <SpaceBetween size='m'>
          <FormInput control={form.control} name='subject' label='Subject' />
          <FormTextarea control={form.control} name='body' label='Body' />
        </SpaceBetween>
      )}
      <FormSelect
        control={form.control}
        name='configurationSet'
        label='Configuration set'
        description={EVENTS_NEED_DESTINATION_NOTE}
        options={[IDENTITY_DEFAULT, ...(sets.data ?? []).map((name) => ({ value: name }))]}
      />
    </FormModal>
  );
}
