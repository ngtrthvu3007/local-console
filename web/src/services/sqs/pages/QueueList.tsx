import { ListHeader } from "@shared/components/ListHeader.tsx";
import { selectionLabels } from "@shared/tableAriaLabels.ts";
import { useState } from "react";
import { useCollectionParams } from "@shared/hooks/useCollectionParams.ts";
import Button from "@cloudscape-design/components/button";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import { ListFilter } from "@shared/components/ListFilter.tsx";
import Table, { TwoLineCell, type TableProps } from "@shared/components/ResponsiveTable.tsx";
import { ActionBar, refreshAction, type BarAction } from "@shared/components/ActionBar.tsx";
import { Figure, FigureHeader } from "@shared/components/Figure.tsx";
import { ListQueuesCommand, SQSClient } from "@aws-sdk/client-sqs";
import { countIn } from "@shared/aws.ts";
import { EmptyState, emptyOrError, type OtherRegions } from "@shared/components/TableStates.tsx";
import { formatDate } from "@localconsole/core/shared";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useHelpPanel } from "@shared/hooks/useHelpPanel.ts";
import { useFollow } from "@shared/hooks/useFollow.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { DeleteQueuesModal } from "../components/DeleteQueuesModal.tsx";
import { useQueues } from "../hooks/useQueues.ts";
import { queueTypeLabel, type Queue, sqsRoutes } from "@localconsole/core/sqs";
import { sqsBaseCrumbs } from "../routes.ts";
import { SqsHelp } from "../help.tsx";

const QUEUE_NAME_FIELD = "name";

const queuesElsewhere: OtherRegions = {
  noun: "queue",
  count: countIn(
    SQSClient,
    async (sqs) => (await sqs.send(new ListQueuesCommand({}))).QueueUrls?.length ?? 0,
  ),
};

export function QueueList() {
  useBreadcrumbs(sqsBaseCrumbs);
  useHelpPanel(SqsHelp);
  const follow = useFollow();
  const { ref, compact } = useIsCompact();
  const queues = useQueues();
  const [deleting, setDeleting] = useState(false);

  const createButton = (
    <Button href={sqsRoutes.createQueue} onFollow={follow}>
      Create queue
    </Button>
  );

  const emptyState = emptyOrError(
    queues,
    <EmptyState title='No queues' otherRegions={queuesElsewhere} action={createButton} />,
  );

  const { items, collectionProps, filterProps, paginationProps, filteredItemsCount, actions } =
    useCollectionParams<Queue>(queues.data ?? [], {
      filtering: {
        empty: emptyState,
      },
      sorting: { defaultState: { sortingColumn: { sortingField: QUEUE_NAME_FIELD } } },
      selection: { trackBy: QUEUE_NAME_FIELD },
    });

  const selected = collectionProps.selectedItems ?? [];
  const finishDelete = () => {
    setDeleting(false);
    actions.setSelectedItems([]);
  };

  const nameLink = (queue: Queue) => (
    <Link href={sqsRoutes.queue(queue.name)} onFollow={follow}>
      {queue.name}
    </Link>
  );
  const nameColumn: TableProps.ColumnDefinition<Queue> = {
    id: "name",
    header: "Name",
    sortingField: QUEUE_NAME_FIELD,
    isRowHeader: true,
    cell: nameLink,
  };
  const availableColumn: TableProps.ColumnDefinition<Queue> = {
    id: "available",
    header: <FigureHeader>Available</FigureHeader>,
    sortingField: "available",
    cell: (queue) => <Figure>{queue.available.toLocaleString()}</Figure>,
  };
  const wideColumns: TableProps.ColumnDefinition<Queue>[] = [
    nameColumn,
    { id: "type", header: "Type", cell: queueTypeLabel },
    availableColumn,
    {
      id: "in-flight",
      header: <FigureHeader>In flight</FigureHeader>,
      sortingField: "inFlight",
      cell: (queue) => <Figure>{queue.inFlight.toLocaleString()}</Figure>,
    },
    { id: "created", header: "Created", cell: (queue) => formatDate(queue.created) },
  ];
  const compactColumns: TableProps.ColumnDefinition<Queue>[] = [
    {
      ...nameColumn,
      cell: (queue) => (
        <TwoLineCell
          primary={nameLink(queue)}
          secondary={[queueTypeLabel(queue), `${queue.inFlight.toLocaleString()} in flight`]}
        />
      ),
    },
    availableColumn,
  ];

  const barActions: BarAction[] = [
    refreshAction(queues),
    { id: "delete", text: "Delete", disabled: !selected.length, onClick: () => setDeleting(true) },
    { id: "create", text: "Create queue", primary: true, href: sqsRoutes.createQueue },
  ];

  const header = (
    <ListHeader
      title='Queues'
      count={queues.data?.length}
      description='Queues hold messages until a consumer handles them.'
      showRegion
      actions={<ActionBar compact={compact} actions={barActions} />}
    />
  );

  const filter = (
    <ListFilter {...filterProps} label='Find queues by name' count={filteredItemsCount} />
  );

  return (
    <div ref={ref}>
      <Table
        {...collectionProps}
        variant='full-page'
        selectionType='multi'
        ariaLabels={selectionLabels<Queue>("queue", (item) => item.name)}
        trackBy={QUEUE_NAME_FIELD}
        items={items}
        loading={queues.isLoading}
        loadingText='Loading queues'
        columnDefinitions={compact ? compactColumns : wideColumns}
        wrapLines={compact}
        header={header}
        filter={filter}
        pagination={<Pagination {...paginationProps} />}
      />
      {deleting && (
        <DeleteQueuesModal
          queues={selected}
          onDismiss={() => setDeleting(false)}
          onDone={finishDelete}
        />
      )}
    </div>
  );
}
