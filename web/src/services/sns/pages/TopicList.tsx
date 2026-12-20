import { RegionName } from "@shared/components/RegionName.tsx";
import { PinServiceButton } from "@shared/components/PinServiceButton.tsx";
import { useState } from "react";
import { useCollectionParams } from "@shared/hooks/useCollectionParams.ts";
import Button from "@cloudscape-design/components/button";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import { ActionBar, refreshAction, type BarAction } from "@shared/components/ActionBar.tsx";
import { Figure, FigureHeader } from "@shared/components/Figure.tsx";
import { ListFilter } from "@shared/components/ListFilter.tsx";
import Table, { TwoLineCell, type TableProps } from "@shared/components/ResponsiveTable.tsx";
import { ListTopicsCommand, SNSClient } from "@aws-sdk/client-sns";
import { countIn } from "@shared/aws.ts";
import { EmptyState, emptyOrError, type OtherRegions } from "@shared/components/TableStates.tsx";
import { pluralize } from "@localconsole/core/shared";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useHelpPanel } from "@shared/hooks/useHelpPanel.ts";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { useFollow } from "@shared/hooks/useFollow.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { selectionLabels } from "@shared/tableAriaLabels.ts";
import { DeleteTopicsModal } from "../components/DeleteTopicsModal.tsx";
import { SnsHelp } from "../help.tsx";
import { useTopics } from "../hooks/useTopics.ts";
import { snsRoutes, topicTypeLabel, type Topic } from "@localconsole/core/sns";
import { snsBaseCrumbs } from "../routes.ts";

const TOPIC_NAME_FIELD = "name";

const topicsElsewhere: OtherRegions = {
  noun: "topic",
  count: countIn(
    SNSClient,
    async (sns) => (await sns.send(new ListTopicsCommand({}))).Topics?.length ?? 0,
  ),
};

export function TopicList() {
  useBreadcrumbs(snsBaseCrumbs);
  useHelpPanel(SnsHelp);
  const follow = useFollow();
  const { ref, compact } = useIsCompact();
  const { region } = useLoadedConfig();
  const topics = useTopics();
  const [deleting, setDeleting] = useState(false);

  const createButton = (
    <Button variant='primary' href={snsRoutes.createTopic} onFollow={follow}>
      Create topic
    </Button>
  );

  const emptyState = emptyOrError(
    topics,
    <EmptyState
      title='No topics'
      otherRegions={topicsElsewhere}
      description={<>You don't have any topics in <RegionName region={region} />.</>}
      action={createButton}
    />,
  );

  const { items, collectionProps, filterProps, paginationProps, filteredItemsCount, actions } =
    useCollectionParams<Topic>(topics.data ?? [], {
      filtering: {
        empty: emptyState,
      },
      sorting: { defaultState: { sortingColumn: { sortingField: TOPIC_NAME_FIELD } } },
      selection: { trackBy: TOPIC_NAME_FIELD },
    });

  const selected = collectionProps.selectedItems ?? [];
  const finishDelete = () => {
    setDeleting(false);
    actions.setSelectedItems([]);
  };

  const nameLink = (topic: Topic) => (
    <Link href={snsRoutes.topic(topic.name)} onFollow={follow}>
      {topic.name}
    </Link>
  );
  const nameColumn: TableProps.ColumnDefinition<Topic> = {
    id: "name",
    header: "Name",
    sortingField: TOPIC_NAME_FIELD,
    isRowHeader: true,
    cell: nameLink,
  };
  const subscriptionsColumn: TableProps.ColumnDefinition<Topic> = {
    id: "subscriptions",
    header: <FigureHeader>Subscriptions</FigureHeader>,
    sortingField: "subscriptions",
    cell: (topic) => <Figure>{topic.subscriptions.toLocaleString()}</Figure>,
  };
  const wideColumns: TableProps.ColumnDefinition<Topic>[] = [
    nameColumn,
    { id: "type", header: "Type", cell: topicTypeLabel },
    subscriptionsColumn,
  ];
  const compactColumns: TableProps.ColumnDefinition<Topic>[] = [
    {
      ...nameColumn,
      cell: (topic) => (
        <TwoLineCell
          primary={nameLink(topic)}
          secondary={[topicTypeLabel(topic), pluralize(topic.subscriptions, "subscription")]}
        />
      ),
    },
  ];

  const barActions: BarAction[] = [
    refreshAction(topics),
    { id: "delete", text: "Delete", disabled: !selected.length, onClick: () => setDeleting(true) },
    { id: "create", text: "Create topic", primary: true, href: snsRoutes.createTopic },
  ];

  const header = (
    <Header
      variant='awsui-h1-sticky'
      info={<PinServiceButton />}
      counter={topics.data ? `(${topics.data.length})` : undefined}
      description={<>Topics fan messages out to queues, functions and HTTP endpoints.<br />Region: <RegionName region={region} />.</>}
      actions={<ActionBar compact={compact} actions={barActions} />}
    >
      Topics
    </Header>
  );

  const filter = (
    <ListFilter {...filterProps} label='Find topics by name' count={filteredItemsCount} />
  );

  return (
    <div ref={ref}>
      <Table
        {...collectionProps}
        variant='full-page'
        selectionType='multi'
        ariaLabels={selectionLabels<Topic>("topic", (item) => item.name)}
        trackBy={TOPIC_NAME_FIELD}
        items={items}
        loading={topics.isLoading}
        loadingText='Loading topics'
        columnDefinitions={compact ? compactColumns : wideColumns}
        wrapLines={compact}
        header={header}
        filter={filter}
        pagination={<Pagination {...paginationProps} />}
      />
      {deleting && (
        <DeleteTopicsModal
          topics={selected}
          onDismiss={() => setDeleting(false)}
          onDone={finishDelete}
        />
      )}
    </div>
  );
}
