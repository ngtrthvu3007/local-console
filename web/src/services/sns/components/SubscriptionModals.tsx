import { useState } from "react";
import { useWatch, type Control, type FieldValues, type Path } from "react-hook-form";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Checkbox from "@cloudscape-design/components/checkbox";
import ExpandableSection from "@cloudscape-design/components/expandable-section";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { BulkActionModal } from "@shared/components/BulkActionModal.tsx";
import {
  FormCheckbox,
  FormInput,
  FormSegmentedControl,
  FormSelect,
} from "@shared/components/form/FormFields.tsx";
import { FormModal } from "@shared/components/form/FormModal.tsx";
import { FormValueEditor } from "@shared/components/ValueEditor.tsx";
import { reformatJson } from "@localconsole/core/shared";
import { notifyOutcome } from "@shared/hooks/useNotify.ts";
import { useZodForm } from "@shared/hooks/useZodForm.ts";
import { useFunctions } from "../../lambda/hooks/useFunctions.ts";
import { useQueues } from "../../sqs/hooks/useQueues.ts";
import {
  FILTER_SCOPES,
  HOST_FROM_CONTAINER,
  HTTP_PROTOCOLS,
  isLocalUrl,
  LOCAL_URL_WARNING,
  PROTOCOLS,
  RAW_DELIVERY_PROTOCOLS,
  SQS_PROTOCOL,
  SUBSCRIPTION_ATTRIBUTES,
  SUBSCRIPTION_DEFAULTS,
  subscriptionTargetError,
  type Protocol,
  createSubscriptionSchema,
  filterPolicySchema,
  protocolLabel,
  type Subscription,
  type Topic,
  filterPolicyAttributes,
} from "@localconsole/core/sns";
import {
  useCreateSubscription,
  useDeleteSubscriptions,
  useSetSubscriptionAttributes,
} from "../hooks/useSubscriptions.ts";
import { SHORT_EDITOR_HEIGHT_PX } from "@shared/constants.ts";

const PROTOCOL_OPTIONS = Object.entries(PROTOCOLS).map(([value, label]) => ({
  value: value as Protocol,
  label,
}));
const SCOPE_OPTIONS = Object.entries(FILTER_SCOPES).map(([id, text]) => ({ id, text }));

const FILTER_POLICY_LABEL = 'Filter policy, e.g. {"type": ["order"]}';

const filterField = <TValues extends FieldValues>(name: "filterScope" | "filterPolicy") =>
  name as Path<TValues>;

function FilterFields<TValues extends FieldValues>({
  control,
}: {
  control: Control<TValues, unknown, FieldValues>;
}) {
  return (
    <SpaceBetween size='m'>
      <FormSegmentedControl
        control={control}
        name={filterField<TValues>("filterScope")}
        label='Filter scope'
        options={SCOPE_OPTIONS}
      />
      <FormValueEditor
        control={control}
        name={filterField<TValues>("filterPolicy")}
        label={FILTER_POLICY_LABEL}
        height={SHORT_EDITOR_HEIGHT_PX}
      />
    </SpaceBetween>
  );
}

export function CreateSubscriptionModal({
  topic,
  onDismiss,
}: {
  topic: Topic;
  onDismiss: () => void;
}) {
  const createSubscription = useCreateSubscription(topic);
  const queues = useQueues();
  const functions = useFunctions();
  const form = useZodForm(createSubscriptionSchema, SUBSCRIPTION_DEFAULTS);
  const protocol = useWatch({ control: form.control, name: "protocol" });
  const url = useWatch({ control: form.control, name: "url" });

  const protocolOptions = PROTOCOL_OPTIONS.map((option) => {
    const reason = subscriptionTargetError(topic, option.value, "");
    return { ...option, disabled: Boolean(reason), description: reason };
  });

  const queueOptions = (queues.data ?? []).map((queue) => {
    const reason = subscriptionTargetError(topic, SQS_PROTOCOL, queue.arn);
    return {
      value: queue.arn,
      label: queue.name,
      disabled: Boolean(reason),
      description: reason ?? queue.arn,
    };
  });

  const functionOptions = (functions.data ?? []).map((item) => ({
    value: item.FunctionArn!,
    label: item.FunctionName,
    description: item.FunctionArn,
  }));

  const submit = form.handleSubmit((values) =>
    createSubscription.mutate(
      values,
      notifyOutcome({
        success: `Subscribed ${protocolLabel(values.protocol)} to ${topic.name}`,
        errorHeader: "Couldn't create the subscription",
        then: onDismiss,
      }),
    ),
  );

  return (
    <FormModal
      header={`Create subscription to ${topic.name}`}
      actionText='Create'
      size='large'
      loading={createSubscription.isPending}
      onSubmit={submit}
      onDismiss={onDismiss}
    >
      <FormSelect
        control={form.control}
        name='protocol'
        label='Protocol'
        options={protocolOptions}
      />
      {protocol === "sqs" && (
        <FormSelect
          control={form.control}
          name='queueArn'
          label='Queue'
          description={
            topic.fifo ? "Order and deduplication apply only to FIFO queues." : undefined
          }
          placeholder='Choose a queue'
          empty='No queues'
          options={queueOptions}
        />
      )}
      {protocol === "lambda" && (
        <FormSelect
          control={form.control}
          name='functionArn'
          label='Function'
          placeholder='Choose a function'
          empty='No functions'
          options={functionOptions}
        />
      )}
      {HTTP_PROTOCOLS.includes(protocol) && (
        <>
          <FormInput
            control={form.control}
            name='url'
            label='URL'
            description={`For an app on your machine use ${protocol}://${HOST_FROM_CONTAINER}:<port>. localhost is Floci itself.`}
            placeholder={`${protocol}://${HOST_FROM_CONTAINER}:3000/sns`}
          />
          {isLocalUrl(url) && <Alert type='warning'>{LOCAL_URL_WARNING}</Alert>}
        </>
      )}
      {RAW_DELIVERY_PROTOCOLS.includes(protocol) && (
        <FormCheckbox
          control={form.control}
          name='rawDelivery'
          text='Raw message delivery'
          description='Send the body as is, without the SNS JSON envelope.'
        />
      )}
      <ExpandableSection headerText='Filter policy - optional'>
        <FilterFields control={form.control} />
      </ExpandableSection>
    </FormModal>
  );
}

export function EditFilterModal({
  subscription,
  topicName,
  onDismiss,
}: {
  subscription: Subscription;
  topicName: string;
  onDismiss: () => void;
}) {
  const setFilter = useSetSubscriptionAttributes(subscription, topicName);

  const form = useZodForm(filterPolicySchema, {
    filterPolicy: reformatJson(subscription.filterPolicy ?? ""),
    filterScope: subscription.filterScope,
  });

  const submit = form.handleSubmit((values) =>
    setFilter.mutate(
      filterPolicyAttributes(values),
      notifyOutcome({
        success: values.filterPolicy.trim()
          ? "Saved the filter policy"
          : "Removed the filter policy",
        errorHeader: "Couldn't save the filter policy",
        then: onDismiss,
      }),
    ),
  );

  return (
    <FormModal
      header='Edit filter policy'
      actionText='Save'
      size='large'
      loading={setFilter.isPending}
      onSubmit={submit}
      onDismiss={onDismiss}
    >
      <Box color='text-body-secondary'>Leave the policy empty to deliver every message.</Box>
      <FilterFields control={form.control} />
    </FormModal>
  );
}

export function EditRawDeliveryModal({
  subscription,
  topicName,
  onDismiss,
}: {
  subscription: Subscription;
  topicName: string;
  onDismiss: () => void;
}) {
  const setRawDelivery = useSetSubscriptionAttributes(subscription, topicName);
  const [rawDelivery, setRaw] = useState(subscription.rawDelivery);

  return (
    <FormModal
      header='Edit raw message delivery'
      actionText='Save'
      loading={setRawDelivery.isPending}
      onSubmit={() =>
        setRawDelivery.mutate(
          { [SUBSCRIPTION_ATTRIBUTES.rawDelivery]: String(rawDelivery) },
          notifyOutcome({
            success: "Saved raw message delivery",
            errorHeader: "Couldn't save raw message delivery",
            then: onDismiss,
          }),
        )
      }
      onDismiss={onDismiss}
    >
      <Checkbox
        checked={rawDelivery}
        description='Send the body as is, without the SNS JSON envelope.'
        onChange={({ detail }) => setRaw(detail.checked)}
      >
        Raw message delivery
      </Checkbox>
    </FormModal>
  );
}

export function DeleteSubscriptionsModal({
  subscriptions,
  topicName,
  onDismiss,
  onDone,
}: {
  subscriptions: readonly Subscription[];
  topicName: string;
  onDismiss: () => void;
  onDone: () => void;
}) {
  const deleteSubscriptions = useDeleteSubscriptions(topicName);

  return (
    <BulkActionModal
      mutation={deleteSubscriptions}
      items={subscriptions}
      lines={subscriptions.map((subscription) => subscription.endpoint)}
      noun='subscription'
      onDismiss={onDismiss}
      onDone={onDone}
    />
  );
}
