import { selectionLabels } from "@shared/tableAriaLabels.ts";
import { useState } from "react";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import Table, { type TableProps } from "@shared/components/ResponsiveTable.tsx";
import { ActionBar, refreshAction, type BarAction } from "@shared/components/ActionBar.tsx";
import { ConfirmModal } from "@shared/components/ConfirmModal.tsx";
import { EmptyState, emptyOrError } from "@shared/components/TableStates.tsx";
import { NOT_AVAILABLE } from "@localconsole/core/shared";
import { useFollow } from "@shared/hooks/useFollow.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { notifyOutcome } from "@shared/hooks/useNotify.ts";
import Link from "@cloudscape-design/components/link";
import { dynamodbRoutes } from "@localconsole/core/dynamodb";
import { s3Routes } from "@localconsole/core/s3";
import { QueueLink } from "../../sqs/components/QueueLink.tsx";
import { TopicLink } from "../../sns/components/TopicLink.tsx";
import { StreamLink } from "../../kinesis/components/StreamLink.tsx";
import {
  EDITABLE_SOURCES,
  EVENT_SOURCE_STATES,
  SOURCE_LABELS,
  TRIGGER_SOURCES,
  type TriggerRowSource,
  type TriggerFormOutput,
  type TriggerRow,
} from "@localconsole/core/lambda";
import {
  useAddTrigger,
  useDeleteTrigger,
  useEditTrigger,
  useSetTriggerEnabled,
  useTriggers,
} from "../hooks/useTriggers.ts";
import { OtherSenders } from "../../integrations/components/OtherSenders.tsx";
import { isViewOnly, selectedTrigger } from "../triggerSelection.ts";
import { AddTriggerModal } from "./AddTriggerModal.tsx";
import { EditTriggerModal } from "./EditTriggerModal.tsx";

function StateCell({ row }: { row: TriggerRow }) {
  const state = row.mapping?.State;
  if (!state) return <>{NOT_AVAILABLE}</>;
  const enabled = state === EVENT_SOURCE_STATES.enabled;
  return <StatusIndicator type={enabled ? "success" : "stopped"}>{state}</StatusIndicator>;
}

const sourceColumn: TableProps.ColumnDefinition<TriggerRow> = {
  id: "source",
  header: "Source",
  cell: (row) => SOURCE_LABELS[row.source],
};

const RESOURCE_NOUNS: Record<TriggerRowSource, string> = {
  s3: "bucket",
  sqs: "queue",
  dynamodb: "table",
  kinesis: "stream",
  sns: "topic",
  eventbridge: "rule",
  scheduler: "schedule",
  cognito: "user pool",
  apigateway: "API",
  secretsmanager: "secret",
  stepfunctions: "state machine",
};

const RESOURCE_HREFS: Partial<Record<TriggerRowSource, (name: string) => string>> = {
  s3: (bucket) => s3Routes.bucket(bucket),
  dynamodb: (table) => dynamodbRoutes.table(table),
};

function ResourceCell({ row }: { row: TriggerRow }) {
  const follow = useFollow();

  if (row.source === "sqs") return <QueueLink name={row.resource} />;
  if (row.source === "sns") return <TopicLink name={row.resource} />;
  if (row.source === "kinesis") return <StreamLink name={row.resource} />;
  const href = row.href ?? RESOURCE_HREFS[row.source]?.(row.resource);
  if (!href) return <>{row.resource}</>;

  return (
    <Link href={href} onFollow={follow}>
      {row.resource}
    </Link>
  );
}

const resourceColumn: TableProps.ColumnDefinition<TriggerRow> = {
  id: "resource",
  header: "Resource",
  isRowHeader: true,
  cell: (row) => <ResourceCell row={row} />,
};

const detailsColumn: TableProps.ColumnDefinition<TriggerRow> = {
  id: "details",
  header: "Details",
  cell: (row) =>
    row.warning ? (
      <SpaceBetween size='xxxs'>
        <span>{row.details}</span>
        <StatusIndicator type='warning'>{row.warning}</StatusIndicator>
      </SpaceBetween>
    ) : (
      row.details
    ),
};

const stateColumn: TableProps.ColumnDefinition<TriggerRow> = {
  id: "state",
  header: "State",
  cell: (row) => <StateCell row={row} />,
};

// S3, SNS and EventBridge senders already have rows in the table above
const FUNCTION_SENDER_KINDS = ["lambda"] as const;

// Details stays visible in the narrow layout: filters, partial batch and failure destinations must not hide
const COLUMNS = [sourceColumn, resourceColumn, detailsColumn, stateColumn];

function UploadButton({ bucket }: { bucket: string }) {
  const follow = useFollow();

  return (
    <Button href={s3Routes.upload(bucket)} onFollow={follow}>
      Upload a file
    </Button>
  );
}

interface Props {
  functionName: string;
  functionArn: string;
}

export function TriggersTab({ functionName, functionArn }: Props) {
  const { ref, compact } = useIsCompact();
  const triggers = useTriggers(functionName, functionArn);
  const addTrigger = useAddTrigger(functionName, functionArn);
  const deleteTrigger = useDeleteTrigger(functionName);
  const editTrigger = useEditTrigger(functionName);
  const setEnabled = useSetTriggerEnabled(functionName);
  const [selected, setSelected] = useState<TriggerRow[]>([]);
  const [openModal, setOpenModal] = useState<"add" | "edit" | "delete" | null>(null);
  const rows = triggers.data ?? [];
  const single = selectedTrigger(rows, selected[0]);
  const mapping = single?.mapping;
  const closeModal = () => setOpenModal(null);

  const finish = () => {
    closeModal();
    setSelected([]);
  };

  const add = (values: TriggerFormOutput) =>
    addTrigger.mutate(
      values,
      notifyOutcome({
        success: `Added ${TRIGGER_SOURCES[values.source]} trigger`,
        successAction: values.source === "s3" ? <UploadButton bucket={values.bucket} /> : undefined,
        errorHeader: "Couldn't add the trigger",
        then: closeModal,
      }),
    );

  const remove = () =>
    single &&
    deleteTrigger.mutate(
      single,
      notifyOutcome({
        success: `Deleted ${SOURCE_LABELS[single.source]} trigger`,
        errorHeader: "Couldn't delete the trigger",
        then: finish,
      }),
    );

  const edit = (values: Parameters<typeof editTrigger.mutate>[0]) =>
    editTrigger.mutate(
      values,
      notifyOutcome({
        success: `Updated trigger ${values.row.resource}`,
        errorHeader: "Couldn't update the trigger",
        then: finish,
      }),
    );

  const toggle = (enabled: boolean) =>
    mapping &&
    setEnabled.mutate(
      { uuid: mapping.UUID!, enabled },
      notifyOutcome({
        success: `${enabled ? "Enabled" : "Disabled"} trigger ${single.resource}`,
        errorHeader: "Couldn't change the trigger",
        then: () => setSelected([]),
      }),
    );

  const isEnabled = mapping?.State === EVENT_SOURCE_STATES.enabled;

  const actions: BarAction[] = [
    refreshAction(triggers),
    {
      id: "enable",
      text: "Enable",
      disabled: !mapping || isEnabled,
      loading: setEnabled.isPending && !isEnabled,
      onClick: () => toggle(true),
    },
    {
      id: "disable",
      text: "Disable",
      disabled: !mapping || !isEnabled,
      loading: setEnabled.isPending && isEnabled,
      onClick: () => toggle(false),
    },
    {
      id: "edit",
      text: "Edit",
      disabled: !single?.mapping || !EDITABLE_SOURCES.includes(single.source),
      onClick: () => setOpenModal("edit"),
    },
    { id: "delete", text: "Delete", disabled: !single, onClick: () => setOpenModal("delete") },
    { id: "add", text: "Add trigger", primary: true, onClick: () => setOpenModal("add") },
  ];

  const header = (
    <Header
      counter={triggers.data ? `(${rows.length})` : undefined}
      description='Run the function when objects change in S3, messages arrive in SQS, items change in DynamoDB, records arrive in Kinesis, a topic publishes in SNS, an EventBridge rule or schedule fires, an API Gateway route is called, or a Step Functions state machine calls it.'
      actions={<ActionBar compact={compact} actions={actions} />}
    >
      Triggers
    </Header>
  );

  const empty = emptyOrError(
    triggers,
    <EmptyState
      title='No triggers'
      description='Add an S3, SQS, DynamoDB or Kinesis trigger to run this function. SNS subscriptions and EventBridge rules are added from their own pages. API Gateway routes and Step Functions states that call the function show here too.'
    />,
  );

  const deleteNotice =
    single?.source === "s3" ? (
      <Box>
        This removes the event notification from bucket <b>{single.resource}</b>: {single.details}
      </Box>
    ) : single?.source === "sns" ? (
      <Box>
        This removes the subscription of topic <b>{single.resource}</b> to this function.
      </Box>
    ) : single?.source === "apigateway" ? (
      <Box>
        This removes the permission that lets API <b>{single.resource}</b> call this function (
        {single.details}). Its route is already gone.
      </Box>
    ) : (
      <Box>
        This removes the {SOURCE_LABELS[single?.source ?? "sqs"]} trigger for{" "}
        {RESOURCE_NOUNS[single?.source ?? "sqs"]} {single?.resource}.
      </Box>
    );

  return (
    <div ref={ref}>
      <SpaceBetween size='l'>
        <Table
          variant='container'
          selectionType='single'
          ariaLabels={selectionLabels<TriggerRow>(
            "trigger",
            (item) => `${item.resource} ${item.id}`,
          )}
          trackBy='id'
          items={rows}
          selectedItems={single ? [single] : []}
          onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
          loading={triggers.isLoading}
          loadingText='Loading triggers'
          isItemDisabled={isViewOnly}
          columnDefinitions={COLUMNS}
          wrapLines
          empty={empty}
          header={header}
        />
        <OtherSenders arn={functionArn} kinds={FUNCTION_SENDER_KINDS} />
      </SpaceBetween>
      {openModal === "add" && (
        <AddTriggerModal
          linkedSourceArns={(triggers.data ?? []).flatMap(
            (row) => row.mapping?.EventSourceArn ?? [],
          )}
          saving={addTrigger.isPending}
          onSave={add}
          onDismiss={closeModal}
        />
      )}
      {openModal === "edit" && single && (
        <EditTriggerModal
          row={single}
          saving={editTrigger.isPending}
          onSave={({ batchSize, options }) => edit({ row: single, batchSize, options })}
          onDismiss={closeModal}
        />
      )}
      {single && (
        <ConfirmModal
          visible={openModal === "delete"}
          header='Delete trigger?'
          actionText='Delete'
          loading={deleteTrigger.isPending}
          onConfirm={remove}
          onDismiss={closeModal}
        >
          {deleteNotice}
        </ConfirmModal>
      )}
    </div>
  );
}
