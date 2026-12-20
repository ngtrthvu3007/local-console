import { RegionName } from "@shared/components/RegionName.tsx";
import { PinServiceButton } from "@shared/components/PinServiceButton.tsx";
import { useState } from "react";
import { useCollectionParams } from "@shared/hooks/useCollectionParams.ts";
import Box from "@cloudscape-design/components/box";
import Header from "@cloudscape-design/components/header";
import Pagination from "@cloudscape-design/components/pagination";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Toggle from "@cloudscape-design/components/toggle";
import { ListFilter } from "@shared/components/ListFilter.tsx";
import Table, { TwoLineCell, type TableProps } from "@shared/components/ResponsiveTable.tsx";
import { ActionBar, refreshAction, type BarAction } from "@shared/components/ActionBar.tsx";
import { EmptyState, emptyOrError } from "@shared/components/TableStates.tsx";
import { DETAIL_SEPARATOR, formatDate } from "@localconsole/core/shared";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useHelpPanel } from "@shared/hooks/useHelpPanel.ts";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { ClearSmsModal } from "../components/ClearSmsModal.tsx";
import { SnsHelp } from "../help.tsx";
import { PublishSmsModal } from "../components/PublishSmsModal.tsx";
import { useSmsInbox } from "../hooks/useSms.ts";
import {
  SEARCH_PARAMS,
  formatPhoneNumber,
  matchesSearch,
  sentAt,
  type Sms,
} from "@localconsole/core/sns";
import { smsCrumbs } from "../routes.ts";

const ID_FIELD = "Id";
const PHONE_NUMBER_STYLE = { whiteSpace: "nowrap" } as const;

function PhoneNumber({ phoneNumber }: { phoneNumber: string }) {
  return <span style={PHONE_NUMBER_STYLE}>{formatPhoneNumber(phoneNumber)}</span>;
}
const MESSAGE_STYLE = { whiteSpace: "pre-wrap" } as const;

function MessageText({ sms }: { sms: Sms }) {
  return (
    <div style={MESSAGE_STYLE}>
      {sms.Subject && (
        <Box variant='small' display='block' color='text-body-secondary'>
          {sms.Subject}
        </Box>
      )}
      {sms.Message}
    </div>
  );
}

export function SmsInbox() {
  useBreadcrumbs(smsCrumbs);
  useHelpPanel(SnsHelp);
  const { region } = useLoadedConfig();
  const { ref, compact } = useIsCompact();
  const [autoRefresh, setAutoRefresh] = useState(false);
  const inbox = useSmsInbox(autoRefresh);
  const [clearing, setClearing] = useState(false);
  const [publishing, setPublishing] = useState(false);

  const { items, collectionProps, filterProps, paginationProps, filteredItemsCount } =
    useCollectionParams<Sms>(
      inbox.data ?? [],
      {
        filtering: {
          empty: emptyOrError(
            inbox,
            <EmptyState
              title='No text messages yet'
              description='SMS your app sends through SNS shows up here.'
            />,
          ),
          filteringFunction: matchesSearch,
        },
      },
      SEARCH_PARAMS.phone,
    );

  const messages = inbox.data ?? [];

  const columns: TableProps.ColumnDefinition<Sms>[] = [
    {
      id: "phone",
      header: "Phone number",
      isRowHeader: true,
      cell: (sms) => <PhoneNumber phoneNumber={sms.PhoneNumber} />,
    },
    { id: "message", header: "Message", cell: (sms) => <MessageText sms={sms} /> },
    { id: "sent", header: "Sent", cell: (sms) => formatDate(sentAt(sms)) },
  ];
  const compactColumns: TableProps.ColumnDefinition<Sms>[] = [
    {
      id: "message",
      header: "Message",
      isRowHeader: true,
      cell: (sms) => (
        <TwoLineCell
          primary={<MessageText sms={sms} />}
          secondary={
            <>
              <PhoneNumber phoneNumber={sms.PhoneNumber} />
              {DETAIL_SEPARATOR}
              {formatDate(sentAt(sms))}
            </>
          }
        />
      ),
    },
  ];

  const barActions: BarAction[] = [
    refreshAction(inbox),
    {
      id: "deleteAll",
      text: "Delete all",
      disabled: !messages.length,
      onClick: () => setClearing(true),
    },
    {
      id: "publish",
      text: "Publish text message",
      primary: true,
      onClick: () => setPublishing(true),
    },
  ];

  const header = (
    <Header
      variant='awsui-h1-sticky'
      info={<PinServiceButton />}
      counter={inbox.data ? `(${messages.length})` : undefined}
      description={<>SMS your app sent through SNS in <RegionName region={region} />. Nothing is delivered. SMS sent to topic subscriptions isn't captured by Floci.</>}
      actions={
        <SpaceBetween direction='horizontal' size='l' alignItems='center'>
          <Toggle checked={autoRefresh} onChange={({ detail }) => setAutoRefresh(detail.checked)}>
            Auto refresh
          </Toggle>
          <ActionBar compact={compact} actions={barActions} />
        </SpaceBetween>
      }
    >
      Text messages
    </Header>
  );

  return (
    <div ref={ref}>
      <Table
        {...collectionProps}
        variant='full-page'
        trackBy={ID_FIELD}
        items={items}
        loading={inbox.isLoading}
        loadingText='Loading text messages'
        columnDefinitions={compact ? compactColumns : columns}
        wrapLines={compact}
        header={header}
        filter={
          <ListFilter
            {...filterProps}
            label='Find by phone number or message'
            count={filteredItemsCount}
          />
        }
        pagination={<Pagination {...paginationProps} />}
      />
      {publishing && <PublishSmsModal onDismiss={() => setPublishing(false)} />}
      {clearing && <ClearSmsModal count={messages.length} onDismiss={() => setClearing(false)} />}
    </div>
  );
}
