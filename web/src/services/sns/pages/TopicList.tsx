import { useState } from "react";
import Button from "@cloudscape-design/components/button";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import { ListTopicsCommand, SNSClient } from "@aws-sdk/client-sns";
import { ActionBar, type BarAction, refreshAction } from "@shared/components";
import {
  emptyOrError,
  EmptyState,
  Figure,
  FigureHeader,
  ListFilter,
  ListHeader,
  type OtherRegions,
  selectionLabels,
  Table,
  type TableProps,
  TwoLineCell,
} from "@shared/components/table";
import {
  useBreadcrumbs,
  useCollectionParams,
  useFollow,
  useHelpPanel,
  useIsCompact,
} from "@shared/hooks";
import { countIn } from "@shared/aws.ts";
import { pluralize } from "@localconsole/core/shared";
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
  const topics = useTopics();
  const [deleting, setDeleting] = useState(false);

  const createButton = (
    <Button href={snsRoutes.createTopic} onFollow={follow}>
      Create topic
    </Button>
  );

  const emptyState = emptyOrError(
    topics,
    <EmptyState title='No topics' otherRegions={topicsElsewhere} action={createButton} />,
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
    <ListHeader
      title='Topics'
      count={topics.data?.length}
      description='Topics fan messages out to queues, functions and HTTP endpoints.'
      showRegion
      actions={<ActionBar compact={compact} actions={barActions} />}
    />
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
