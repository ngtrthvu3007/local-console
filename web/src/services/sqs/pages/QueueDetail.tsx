import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import ContentLayout from "@cloudscape-design/components/content-layout";
import Header from "@cloudscape-design/components/header";
import Tabs, { type TabsProps } from "@cloudscape-design/components/tabs";
import { ActionBar, type BarAction, pageState, StackLink } from "@shared/components";
import { useBreadcrumbs, useHelpPanel, useIsCompact, useTabParam } from "@shared/hooks";
import { useAutoRefresh } from "@shared/settings.ts";
import { DETAIL_SEPARATOR, lastArnPart } from "@localconsole/core/shared";
import { DeleteQueuesModal } from "../components/DeleteQueuesModal.tsx";
import { QueueLink } from "../components/QueueLink.tsx";
import { MessagesTab } from "../components/MessagesTab.tsx";
import { PurgeModal, RedriveModal, SendMessageModal } from "../components/MessageModals.tsx";
import { SettingsTab } from "../components/SettingsTab.tsx";
import { TriggersTab } from "../components/TriggersTab.tsx";
import {
  isQueueMissing,
  messageCountsText,
  queueTypeLabel,
  type Queue,
  QUEUE_TABS,
  sqsRoutes,
} from "@localconsole/core/sqs";
import { useDeadLetterSources, useQueue } from "../hooks/useQueues.ts";
import { queueCrumbs } from "../routes.ts";
import { SqsHelp } from "../help.tsx";

const MODALS = { send: "send", purge: "purge", delete: "delete", redrive: "redrive" } as const;
type ModalId = (typeof MODALS)[keyof typeof MODALS];

function QueueView({
  queue,
  autoRefresh,
  onAutoRefreshChange,
}: {
  queue: Queue;
  autoRefresh: boolean;
  onAutoRefreshChange: (autoRefresh: boolean) => void;
}) {
  const navigate = useNavigate();
  const { ref, compact } = useIsCompact();
  const [tab, setTab] = useTabParam(QUEUE_TABS, QUEUE_TABS.messages);
  const sources = useDeadLetterSources(queue);
  const sourceNames = sources.data ?? [];
  const [modal, setModal] = useState<ModalId | null>(null);
  const closeModal = () => setModal(null);

  const tabs: TabsProps.Tab[] = [
    {
      id: QUEUE_TABS.messages,
      label: "Messages",
      content: (
        <MessagesTab
          queue={queue}
          autoRefresh={autoRefresh}
          onAutoRefreshChange={onAutoRefreshChange}
        />
      ),
    },
    { id: QUEUE_TABS.triggers, label: "Lambda triggers", content: <TriggersTab queue={queue} /> },
    { id: QUEUE_TABS.settings, label: "Settings", content: <SettingsTab queue={queue} /> },
  ];

  const barActions: BarAction[] = [
    ...(sourceNames.length
      ? [{ id: MODALS.redrive, text: "Start DLQ redrive", onClick: () => setModal(MODALS.redrive) }]
      : []),
    { id: MODALS.purge, text: "Purge", onClick: () => setModal(MODALS.purge) },
    { id: MODALS.delete, text: "Delete", onClick: () => setModal(MODALS.delete) },
    { id: MODALS.send, text: "Send message", primary: true, onClick: () => setModal(MODALS.send) },
  ];

  const header = (
    <Header
      variant='h1'
      description={
        <>
          {queueTypeLabel(queue)}
          {DETAIL_SEPARATOR}
          {messageCountsText(queue)}
          {queue.redrivePolicy && (
            <>
              {DETAIL_SEPARATOR}DLQ:{" "}
              <QueueLink name={lastArnPart(queue.redrivePolicy.deadLetterTargetArn)} />
            </>
          )}
          <StackLink separated type='AWS::SQS::Queue' physicalId={queue.url} />
        </>
      }
      actions={<ActionBar compact={compact} actions={barActions} />}
    >
      {queue.name}
    </Header>
  );

  return (
    <div ref={ref}>
      <ContentLayout header={header}>
        <Tabs activeTabId={tab} tabs={tabs} onChange={({ detail }) => setTab(detail.activeTabId)} />
      </ContentLayout>
      {modal === MODALS.send && <SendMessageModal queue={queue} onDismiss={closeModal} />}
      {modal === MODALS.purge && <PurgeModal queue={queue} onDismiss={closeModal} />}
      {modal === MODALS.redrive && (
        <RedriveModal queue={queue} sources={sourceNames} onDismiss={closeModal} />
      )}
      {modal === MODALS.delete && (
        <DeleteQueuesModal
          queues={[queue]}
          onDismiss={closeModal}
          onDone={() => navigate(sqsRoutes.queues)}
        />
      )}
    </div>
  );
}

export function QueueDetail() {
  const { queue: queueName = "" } = useParams();
  // Auto refresh lives on the Messages tab but also refreshes the header's message counts
  const [autoRefresh, setAutoRefresh] = useAutoRefresh();
  const details = useQueue(queueName, autoRefresh);

  useBreadcrumbs(queueCrumbs(queueName));
  useHelpPanel(SqsHelp);

  const state = pageState(details, {
    ready: Boolean(details.data),
    notFound: details.isError && isQueueMissing(details.error),
    title: `Queue ${queueName} not found`,
    backHref: sqsRoutes.queues,
    backText: "View queues",
  });
  if (state || !details.data) return state;

  return (
    <QueueView
      queue={details.data}
      autoRefresh={autoRefresh}
      onAutoRefreshChange={setAutoRefresh}
    />
  );
}
