import Button from "@cloudscape-design/components/button";
import { IdentityType, VerificationStatus } from "@aws-sdk/client-sesv2";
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
import { useIdentities } from "../hooks/useIdentities.ts";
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
  onDismiss: () => void;
}

export function SendEmailModal({ from, onDismiss }: Props) {
  const identities = useIdentities();
  const sets = useConfigurationSets();
  const sendEmail = useSendEmail();
  const form = useZodForm(testEmailSchema, { ...INITIAL_VALUES, from });
  const scenario = useWatch({ control: form.control, name: "scenario" });

  const senders = (identities.data ?? []).filter(
    (identity) =>
      identity.IdentityType === IdentityType.EMAIL_ADDRESS &&
      identity.VerificationStatus === VerificationStatus.SUCCESS,
  );

  const submit = form.handleSubmit((values) => {
    const to = recipientOf(values);
    sendEmail.mutate(
      {
        from: values.from,
        to,
        configurationSet: values.configurationSet || undefined,
        content: { subject: values.subject, body: values.body },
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
        options={senders.map(({ IdentityName }) => ({ value: IdentityName }))}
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
      <FormInput control={form.control} name='subject' label='Subject' />
      <FormTextarea control={form.control} name='body' label='Body' />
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
