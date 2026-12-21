import { useState } from "react";
import { useCollection } from "@cloudscape-design/collection-hooks";
import CollectionPreferences from "@cloudscape-design/components/collection-preferences";
import Header from "@cloudscape-design/components/header";
import KeyValuePairs from "@cloudscape-design/components/key-value-pairs";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Box from "@cloudscape-design/components/box";
import Toggle from "@cloudscape-design/components/toggle";
import type { Message } from "@aws-sdk/client-sqs";
import { ActionBar, refreshAction, type BarAction } from "@shared/components/ActionBar.tsx";
import { jsonHighlightIfValid } from "@shared/codeHighlight.ts";
import { CodeSnippet } from "@shared/components/CodeSnippet.tsx";
import { Figure, FigureHeader } from "@shared/components/Figure.tsx";
import { ResponsiveActions } from "@shared/components/ResponsiveActions.tsx";
import Table, { TwoLineCell, type TableProps } from "@shared/components/ResponsiveTable.tsx";
import { EmptyState, emptyOrError } from "@shared/components/TableStates.tsx";
import { ITEM_LIST_WIDTH_PX } from "@shared/constants.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { useOpenParam } from "@shared/hooks/useOpenParam.ts";
import { useSplitPanel } from "@shared/hooks/useSplitPanel.ts";
import { useTablePreferences } from "@shared/hooks/useTablePreferences.ts";
import { lastArnPart, reformatJson } from "@localconsole/core/shared";
import { TopicLink } from "../../sns/components/TopicLink.tsx";
import { usePeek } from "../hooks/useMessages.ts";
import {
  bodyPreview,
  bodyText,
  messageAttributeText,
  messageIdPreview,
  receiveCountOf,
  sentText,
  systemAttributeText,
  messageCountsText,
  unwrapSnsEnvelope,
  type Queue,
  SEARCH_PARAMS,
} from "@localconsole/core/sqs";
import { BodyPreview, PollModal } from "./MessageModals.tsx";

const PREFERENCES_KEY = "sqs-messages";

function MessageDetails({ message }: { message: Message }) {
  const systemAttributes = Object.entries(message.Attributes ?? {}).map(([label, value]) => ({
    label,
    value: systemAttributeText(label, value),
  }));
  const messageAttributes = Object.entries(message.MessageAttributes ?? {}).map(
    ([label, value]) => ({ label, value: messageAttributeText(value) }),
  );
  const sns = unwrapSnsEnvelope(message.Body ?? "");
  const [showEnvelope, setShowEnvelope] = useState(false);
  const code = sns && !showEnvelope ? reformatJson(sns.message) : bodyText(message);

  return (
    <SpaceBetween size='l'>
      {sns && (
        <SpaceBetween size='s' direction='horizontal' alignItems='center'>
          <Box>
            From topic <TopicLink name={lastArnPart(sns.topicArn)} />
          </Box>
          <Toggle checked={showEnvelope} onChange={({ detail }) => setShowEnvelope(detail.checked)}>
            Show SNS envelope
          </Toggle>
        </SpaceBetween>
      )}
      <CodeSnippet code={code} highlight={jsonHighlightIfValid(code)} wrap />
      {messageAttributes.length > 0 && (
        <SpaceBetween size='s'>
          <Header variant='h3'>Message attributes</Header>
          <KeyValuePairs items={messageAttributes} />
        </SpaceBetween>
      )}
      <SpaceBetween size='s'>
        <Header variant='h3'>System attributes</Header>
        <KeyValuePairs items={systemAttributes} />
      </SpaceBetween>
    </SpaceBetween>
  );
}

interface Props {
  queue: Queue;
  autoRefresh: boolean;
  onAutoRefreshChange: (autoRefresh: boolean) => void;
}

export function MessagesTab({ queue, autoRefresh, onAutoRefreshChange }: Props) {
  const { ref, compact } = useIsCompact(ITEM_LIST_WIDTH_PX);
  const peek = usePeek(queue, autoRefresh);
  const opened = useOpenParam(SEARCH_PARAMS.message);
  const [polling, setPolling] = useState(false);
  const messages = peek.data ?? [];
  const preferences = useTablePreferences(PREFERENCES_KEY);
  const { items, paginationProps } = useCollection(messages, {
    pagination: { pageSize: preferences.pageSize },
  });
  const openMessage = messages.find((message) => message.MessageId === opened.openId);

  useSplitPanel(
    openMessage
      ? {
          header: openMessage.MessageId!,
          description: sentText(openMessage),
          onClose: opened.close,
          body: <MessageDetails key={openMessage.MessageId} message={openMessage} />,
        }
      : null,
  );

  const idLink = (message: Message) => (
    <Link
      href={opened.href(message.MessageId!)}
      onFollow={(event) => {
        event.preventDefault();
        opened.open(message.MessageId!);
      }}
    >
      {/* Cloudscape Table has no "open row" style */}
      {message.MessageId === opened.openId ? (
        <strong>{messageIdPreview(message)}</strong>
      ) : (
        messageIdPreview(message)
      )}
    </Link>
  );
  const receivedColumn: TableProps.ColumnDefinition<Message> = {
    id: "received",
    header: <FigureHeader>Received</FigureHeader>,
    cell: (message) => <Figure>{receiveCountOf(message)}</Figure>,
  };
  const wideColumns: TableProps.ColumnDefinition<Message>[] = [
    { id: "id", header: "Message ID", isRowHeader: true, cell: idLink },
    { id: "sent", header: "Sent", cell: sentText },
    receivedColumn,
    { id: "body", header: "Body", cell: (message) => <BodyPreview message={message} /> },
  ];
  const compactColumns: TableProps.ColumnDefinition<Message>[] = [
    {
      id: "id",
      header: "Message ID",
      isRowHeader: true,
      cell: (message) => (
        <TwoLineCell
          primary={idLink(message)}
          secondary={[sentText(message), bodyPreview(message)]}
        />
      ),
    },
    receivedColumn,
  ];

  const barActions: BarAction[] = [
    refreshAction(peek),
    // Pinned: the tab has no primary button, and narrow layouts shouldn't fold Poll into a one-item menu
    { id: "poll", text: "Poll for messages", pinned: true, onClick: () => setPolling(true) },
  ];

  const header = (
    <Header
      counter={peek.data ? `(${messages.length})` : undefined}
      description={`${messageCountsText(queue)}. Peek doesn't change the queue. Use Poll to act as a consumer.`}
      actions={
        <ResponsiveActions>
          <Toggle
            checked={autoRefresh}
            onChange={({ detail }) => onAutoRefreshChange(detail.checked)}
          >
            Auto refresh
          </Toggle>
          <ActionBar compact={compact} actions={barActions} />
        </ResponsiveActions>
      }
    >
      Messages
    </Header>
  );

  return (
    <div ref={ref}>
      <Table
        variant='container'
        trackBy='MessageId'
        items={items}
        loading={peek.isLoading}
        loadingText='Loading messages'
        columnDefinitions={compact ? compactColumns : wideColumns}
        wrapLines={compact}
        empty={emptyOrError(
          peek,
          <EmptyState title='No messages' description='Send a message to try a consumer.' />,
        )}
        header={header}
        pagination={<Pagination {...paginationProps} />}
        preferences={<CollectionPreferences {...preferences.preferencesProps()} />}
      />
      {polling && <PollModal queue={queue} onDismiss={() => setPolling(false)} />}
    </div>
  );
}
