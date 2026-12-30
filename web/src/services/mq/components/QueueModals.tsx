import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import ExpandableSection from "@cloudscape-design/components/expandable-section";
import KeyValuePairs from "@cloudscape-design/components/key-value-pairs";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import {
  DEFAULT_EXCHANGE,
  DEFAULT_EXCHANGE_NOTE,
  DURABLE_NOTE,
  NOT_ROUTED_TEXT,
  PEEK_COUNT,
  PEEK_NOTE,
  exchangeValue,
  type PeekedMessage,
} from "@server/routes/rabbitmq/contract.ts";
import { pluralize, reformatJson, truncate, wholeNumberIn } from "@localconsole/core/shared";
import { useCreateQueue, useExchanges, usePeek, usePublish } from "../hooks/useRabbit.ts";
import { CREATE_QUEUE_DEFAULTS, createQueueSchema, publishSchema } from "@localconsole/core/mq";
import { SHORT_EDITOR_HEIGHT_PX } from "@shared/constants.ts";
import { z } from "zod";
import { CodeSnippet, jsonHighlightIfValid } from "@shared/components/code";
import {
  FormCheckbox,
  FormInput,
  FormModal,
  FormSelect,
  FormValueEditor,
} from "@shared/components/form";
import { ErrorState } from "@shared/components/table";
import { notifyOutcome, useRunOnMount, useZodForm } from "@shared/hooks";

const peekSchema = z.object({ count: wholeNumberIn(PEEK_COUNT) });

const DEFAULT_EXCHANGE_LABEL = "(AMQP default)";

export const exchangeLabel = (name: string) => name || DEFAULT_EXCHANGE_LABEL;

interface BrokerProps {
  broker: string;
  authorization: string;
  onDismiss: () => void;
}

export function CreateQueueModal({ broker, authorization, onDismiss }: BrokerProps) {
  const createQueue = useCreateQueue(broker, authorization);
  const form = useZodForm(createQueueSchema, { name: "", ...CREATE_QUEUE_DEFAULTS });

  const submit = form.handleSubmit((values) =>
    createQueue.mutate(
      values,
      notifyOutcome({
        success: `Created queue ${values.name}`,
        errorHeader: `Couldn't create ${values.name}`,
        then: onDismiss,
      }),
    ),
  );

  return (
    <FormModal
      header='Create queue'
      actionText='Create queue'
      loading={createQueue.isPending}
      onSubmit={submit}
      onDismiss={onDismiss}
    >
      <FormInput control={form.control} name='name' label='Name' placeholder='orders' autoFocus />
      <FormCheckbox
        control={form.control}
        name='durable'
        text='Durable'
        description={DURABLE_NOTE}
      />
    </FormModal>
  );
}

// Opened from a queue: publish straight to it via the default exchange
export function PublishModal({
  broker,
  authorization,
  queue,
  onDismiss,
}: BrokerProps & { queue?: string }) {
  const publish = usePublish(broker, authorization);
  const exchanges = useExchanges(broker, authorization);

  const form = useZodForm(publishSchema, {
    exchange: DEFAULT_EXCHANGE,
    routingKey: queue ?? "",
    payload: "",
  });

  const options = (exchanges.data ?? []).map((exchange) => ({
    value: exchangeValue(exchange.name),
    label: exchangeLabel(exchange.name),
    description: exchange.type,
  }));

  const submit = form.handleSubmit((values) =>
    publish.mutate(
      values,
      notifyOutcome({
        // RabbitMQ accepts messages that reach no queue: say so, so the dev checks the routing key
        success: (result) => (result.routed ? "Published message" : NOT_ROUTED_TEXT),
        errorHeader: "Couldn't publish",
        then: onDismiss,
      }),
    ),
  );

  return (
    <FormModal
      header='Publish message'
      actionText='Publish'
      size='medium'
      loading={publish.isPending}
      onSubmit={submit}
      onDismiss={onDismiss}
    >
      <FormSelect control={form.control} name='exchange' label='Exchange' options={options} />
      <FormInput
        control={form.control}
        name='routingKey'
        label='Routing key'
        placeholder='orders'
        constraintText={DEFAULT_EXCHANGE_NOTE}
      />
      <FormValueEditor
        control={form.control}
        name='payload'
        label='Payload'
        height={SHORT_EDITOR_HEIGHT_PX}
      />
    </FormModal>
  );
}

const PAYLOAD_PREVIEW_LENGTH = 40;

interface MessageCardProps {
  message: PeekedMessage;
  position: number;
  defaultExpanded: boolean;
}

function MessageCard({ message, position, defaultExpanded }: MessageCardProps) {
  return (
    <ExpandableSection
      defaultExpanded={defaultExpanded}
      headerText={`Message ${position}`}
      headerDescription={[
        `Routing key ${message.routingKey || "—"}`,
        `exchange ${exchangeLabel(message.exchange)}`,
        message.redelivered ? "redelivered" : undefined,
        message.truncated ? "truncated" : undefined,
        truncate(message.payload, PAYLOAD_PREVIEW_LENGTH),
      ]
        .filter(Boolean)
        .join(" · ")}
    >
      <ColumnLayout columns={1}>
        <CodeSnippet
          code={reformatJson(message.payload)}
          highlight={jsonHighlightIfValid(message.payload)}
          wrap
        />
        {Object.keys(message.properties).length > 0 && (
          <KeyValuePairs
            items={Object.entries(message.properties).map(([label, value]) => ({
              label,
              value: typeof value === "string" ? value : JSON.stringify(value),
            }))}
          />
        )}
      </ColumnLayout>
    </ExpandableSection>
  );
}

export function PeekedMessages({ messages }: { messages: PeekedMessage[] }) {
  return (
    <SpaceBetween size='s'>
      <Box color='text-body-secondary'>Showing {pluralize(messages.length, "message")}</Box>
      {messages.map((message, position) => (
        <MessageCard
          key={position}
          message={message}
          position={position + 1}
          defaultExpanded={messages.length === 1}
        />
      ))}
    </SpaceBetween>
  );
}

export function PeekModal({
  broker,
  authorization,
  queue,
  onDismiss,
}: BrokerProps & { queue: string }) {
  const peek = usePeek(broker, authorization);
  const form = useZodForm(peekSchema, { count: String(PEEK_COUNT.default) });
  const run = form.handleSubmit(({ count }) => peek.mutate({ queue, count }));
  useRunOnMount(() => peek.mutate({ queue, count: PEEK_COUNT.default }));

  const messages = peek.data ?? [];

  return (
    <FormModal
      header={`Messages in ${queue}`}
      actionText='Peek again'
      cancelText='Close'
      size='large'
      loading={peek.isPending}
      onSubmit={run}
      onDismiss={onDismiss}
    >
      <FormInput
        control={form.control}
        name='count'
        label='Number of messages'
        constraintText={`${PEEK_COUNT.min}–${PEEK_COUNT.max}. ${PEEK_NOTE}`}
      />
      {peek.isPending && <StatusIndicator type='loading'>Loading messages</StatusIndicator>}
      {peek.isError && <ErrorState error={peek.error} onRetry={() => run()} />}
      {peek.isSuccess && messages.length === 0 && <Alert type='info'>The queue is empty.</Alert>}
      {messages.length > 0 && <PeekedMessages messages={messages} />}
    </FormModal>
  );
}
