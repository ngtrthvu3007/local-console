import { useState } from "react";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import type { KeyValuePairsProps } from "@cloudscape-design/components/key-value-pairs";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import { DetailPairs } from "@shared/components/DetailPairs.tsx";
import Table, { TwoLineCell, type TableProps } from "@shared/components/ResponsiveTable.tsx";
import type {
  GlobalSecondaryIndexDescription,
  LocalSecondaryIndexDescription,
  TableDescription,
} from "@aws-sdk/client-dynamodb";
import { ConnectCard } from "@shared/components/CodeSamples.tsx";
import { copyable } from "@shared/components/CopyButton.tsx";
import { EmptyState, emptyOrError } from "@shared/components/TableStates.tsx";
import { NOT_AVAILABLE, formatDate } from "@localconsole/core/shared";
import { ITEM_LIST_WIDTH_PX } from "@shared/constants.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { StreamTriggersTable } from "../../lambda/components/StreamTriggers.tsx";
import { useStreamTriggers } from "../../lambda/hooks/useTriggers.ts";
import {
  PROJECTION_LABELS,
  SSE_TYPE_KMS,
  STREAM_VIEW_TYPES,
  TTL_STATUS_ENABLED,
  type StreamViewTypeId,
  keyAttributesOf,
  keySchemaOf,
} from "@localconsole/core/dynamodb";
import { useTimeToLive } from "../hooks/useTableSettings.ts";
import { tableSample } from "../codeSamples.ts";
import { KeyLink } from "../../kms/components/KeyLink.tsx";
import { KeyLabel, keyText } from "./KeyLabel.tsx";
import { StreamModal, TimeToLiveModal } from "./SettingsModals.tsx";

const GENERAL_COLUMNS = 3;
type ModalId = "ttl" | "stream";

interface IndexRow {
  name: string;
  type: "GSI" | "LSI";
  index: GlobalSecondaryIndexDescription | LocalSecondaryIndexDescription;
}

// No SSEDescription = AWS owned key (default); KMS without a key = AWS managed
function TableEncryptionValue({ table }: { table: TableDescription }) {
  const sse = table.SSEDescription;
  if (sse?.KMSMasterKeyArn) return <KeyLink value={sse.KMSMasterKeyArn} />;
  return <>{sse?.SSEType === SSE_TYPE_KMS ? "AWS managed key" : "Owned by Amazon DynamoDB"}</>;
}

export function SettingsTab({ table }: { table: TableDescription }) {
  const tableName = table.TableName!;
  const { ref, compact } = useIsCompact(ITEM_LIST_WIDTH_PX);
  const keys = keySchemaOf(table);
  const timeToLive = useTimeToLive(tableName);
  const stream = table.StreamSpecification;
  const streamOn = Boolean(stream?.StreamEnabled && table.LatestStreamArn);
  const triggers = useStreamTriggers(streamOn ? table.LatestStreamArn : undefined);
  const [modal, setModal] = useState<ModalId | null>(null);
  const closeModal = () => setModal(null);
  const triggerCount = triggers.data?.length ?? 0;

  // ---------- General information ----------

  const generalItems: KeyValuePairsProps.Item[] = [
    { label: "Partition key", value: <KeyLabel attribute={keys.partitionKey} /> },
    { label: "Sort key", value: <KeyLabel attribute={keys.sortKey} /> },
    { label: "Items", value: (table.ItemCount ?? 0).toLocaleString() },
    { label: "Created", value: formatDate(table.CreationDateTime) },
    { label: "Encryption", value: <TableEncryptionValue table={table} /> },
  ];

  // ---------- Indexes ----------

  const indexRows: IndexRow[] = [
    ...(table.GlobalSecondaryIndexes ?? []).map((index) => ({
      name: index.IndexName!,
      type: "GSI" as const,
      index,
    })),
    ...(table.LocalSecondaryIndexes ?? []).map((index) => ({
      name: index.IndexName!,
      type: "LSI" as const,
      index,
    })),
  ];
  const indexKeys = (row: IndexRow) => keySchemaOf(table, row.name);
  const projectionText = (row: IndexRow) =>
    PROJECTION_LABELS[row.index.Projection?.ProjectionType ?? ""] ?? NOT_AVAILABLE;
  const indexColumns: TableProps.ColumnDefinition<IndexRow>[] = compact
    ? [
        {
          id: "index",
          header: "Index",
          isRowHeader: true,
          cell: (row) => (
            <TwoLineCell
              primary={`${row.name} · ${row.type}`}
              secondary={[
                keyText(indexKeys(row).partitionKey),
                indexKeys(row).sortKey && keyText(indexKeys(row).sortKey!),
                projectionText(row),
              ]}
            />
          ),
        },
      ]
    : [
        { id: "name", header: "Name", isRowHeader: true, cell: (row) => row.name },
        { id: "type", header: "Type", cell: (row) => row.type },
        {
          id: "partition-key",
          header: "Partition key",
          cell: (row) => <KeyLabel attribute={indexKeys(row).partitionKey} />,
        },
        {
          id: "sort-key",
          header: "Sort key",
          cell: (row) => <KeyLabel attribute={indexKeys(row).sortKey} />,
        },
        { id: "projection", header: "Projection", cell: projectionText },
      ];

  const ttlOn = timeToLive.data?.TimeToLiveStatus === TTL_STATUS_ENABLED;
  const ttlBody = timeToLive.isLoading ? (
    <StatusIndicator type='loading'>Loading</StatusIndicator>
  ) : ttlOn ? (
    <SpaceBetween size='xs'>
      <StatusIndicator type='success'>
        On · attribute {timeToLive.data?.AttributeName}
      </StatusIndicator>
      <Box variant='small' color='text-body-secondary'>
        Unix time in seconds. Floci deletes expired items every 60 seconds; until then they can
        still be read.
      </Box>
    </SpaceBetween>
  ) : (
    <Box color='text-body-secondary'>
      Off. Turn it on to delete items after a time stored in one of their attributes.
    </Box>
  );

  const streamBody = streamOn ? (
    <SpaceBetween size='xs'>
      <StatusIndicator type='success'>
        On ·{" "}
        {STREAM_VIEW_TYPES[stream?.StreamViewType as StreamViewTypeId] ?? stream?.StreamViewType}
      </StatusIndicator>
      {copyable(table.LatestStreamArn)}
    </SpaceBetween>
  ) : (
    <Box color='text-body-secondary'>
      Off. Turn it on to trigger Lambda functions when items change.
    </Box>
  );

  const editButton = (id: ModalId) => (
    <Button onClick={() => setModal(id)} disabled={id === "ttl" && !timeToLive.data}>
      Edit
    </Button>
  );

  return (
    <div ref={ref}>
      <SpaceBetween size='l'>
        <Container header={<Header variant='h2'>General information</Header>}>
          <DetailPairs
            columns={GENERAL_COLUMNS}
            wideItems={[{ label: "ARN", value: copyable(table.TableArn) }]}
            items={generalItems}
          />
        </Container>
        <ConnectCard sample={tableSample(tableName, keyAttributesOf(keys))} />

        <Table
          variant='container'
          items={indexRows}
          trackBy='name'
          columnDefinitions={indexColumns}
          wrapLines
          empty={
            <EmptyState
              title='No indexes'
              description='Add an index with UpdateTable from the CLI or IaC.'
            />
          }
          header={<Header counter={`(${indexRows.length})`}>Indexes</Header>}
        />

        <ColumnLayout columns={2}>
          <Container
            fitHeight
            header={
              <Header variant='h2' actions={editButton("ttl")}>
                Time to Live (TTL)
              </Header>
            }
          >
            {timeToLive.isError ? emptyOrError(timeToLive, null) : ttlBody}
          </Container>
          <Container
            fitHeight
            header={
              <Header variant='h2' actions={editButton("stream")}>
                Stream
              </Header>
            }
          >
            {streamBody}
          </Container>
        </ColumnLayout>

        {streamOn && table.LatestStreamArn && (
          <StreamTriggersTable
            source='dynamodb'
            sourceName={tableName}
            streamArn={table.LatestStreamArn}
            runsWhen={`items in ${tableName} change`}
            description='Functions that run when items in this table change.'
            compact={compact}
          />
        )}
      </SpaceBetween>

      {modal === "ttl" && timeToLive.data && (
        <TimeToLiveModal table={tableName} current={timeToLive.data} onDismiss={closeModal} />
      )}
      {modal === "stream" && (
        <StreamModal
          table={tableName}
          current={stream}
          triggerCount={triggerCount}
          onDismiss={closeModal}
        />
      )}
    </div>
  );
}
