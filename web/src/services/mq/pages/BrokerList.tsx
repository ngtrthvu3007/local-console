import { selectionLabels } from "@shared/tableAriaLabels.ts";
import { useState } from "react";
import { useCollectionParams } from "@shared/hooks/useCollectionParams.ts";
import Button from "@cloudscape-design/components/button";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Table, { TwoLineCell, type TableProps } from "@shared/components/ResponsiveTable.tsx";
import TextFilter from "@cloudscape-design/components/text-filter";
import type { BrokerSummary } from "@aws-sdk/client-mq";
import { ActionBar, refreshAction, type BarAction } from "@shared/components/ActionBar.tsx";
import { MqClient } from "@aws-sdk/client-mq";
import { createMqService } from "@localconsole/core/mq";
import { countIn } from "@shared/aws.ts";
import {
  EmptyState,
  emptyOrError,
  noMatchState,
  type OtherRegions,
} from "@shared/components/TableStates.tsx";
import { formatDate } from "@localconsole/core/shared";
import { TABLE_PAGE_SIZE } from "@shared/constants.ts";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { useFollow } from "@shared/hooks/useFollow.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { BrokerStatus } from "../components/BrokerStatus.tsx";
import { DeleteBrokersModal } from "../components/DeleteBrokersModal.tsx";
import { ENGINE_LABEL, mqRoutes } from "@localconsole/core/mq";
import { useBrokers } from "../hooks/useBrokers.ts";
import { mqBaseCrumbs } from "../routes.ts";

const NAME_FIELD = "BrokerName";
const ID_FIELD = "BrokerId";

function BrokerName({
  broker,
  follow,
}: {
  broker: BrokerSummary;
  follow: ReturnType<typeof useFollow>;
}) {
  return (
    <SpaceBetween direction='horizontal' size='xs' alignItems='center'>
      <Link href={mqRoutes.broker(broker.BrokerId!)} onFollow={follow}>
        {broker.BrokerName}
      </Link>
      <BrokerStatus state={broker.BrokerState} />
    </SpaceBetween>
  );
}

const brokersElsewhere: OtherRegions = {
  noun: "broker",
  count: countIn(MqClient, async (mq) => (await createMqService(mq).listBrokers()).length),
};

export function BrokerList() {
  useBreadcrumbs(mqBaseCrumbs);
  const follow = useFollow();
  const { ref, compact } = useIsCompact();
  const { region } = useLoadedConfig();
  const brokers = useBrokers();
  const [deleting, setDeleting] = useState(false);

  const createButton = (
    <Button variant='primary' href={mqRoutes.createBroker} onFollow={follow}>
      Create broker
    </Button>
  );

  const { items, collectionProps, filterProps, paginationProps, filteredItemsCount, actions } =
    useCollectionParams<BrokerSummary>(brokers.data ?? [], {
      filtering: {
        empty: emptyOrError(
          brokers,
          <EmptyState
            title='No brokers'
            otherRegions={brokersElsewhere}
            description={`You don't have any brokers in ${region}.`}
            action={createButton}
          />,
        ),
        noMatch: noMatchState(() => actions.setFiltering("")),
      },
      sorting: { defaultState: { sortingColumn: { sortingField: NAME_FIELD } } },
      pagination: { pageSize: TABLE_PAGE_SIZE },
      selection: { trackBy: ID_FIELD },
    });

  const selected = collectionProps.selectedItems ?? [];
  const finishDelete = () => {
    setDeleting(false);
    actions.setSelectedItems([]);
  };

  const nameColumn: TableProps.ColumnDefinition<BrokerSummary> = {
    id: "name",
    header: "Name",
    sortingField: NAME_FIELD,
    isRowHeader: true,
    cell: (broker) => <BrokerName broker={broker} follow={follow} />,
  };
  const wideColumns: TableProps.ColumnDefinition<BrokerSummary>[] = [
    nameColumn,
    { id: "engine", header: "Engine", cell: () => ENGINE_LABEL },
    {
      id: "created",
      header: "Created",
      sortingField: "Created",
      cell: (broker) => formatDate(broker.Created),
    },
  ];
  const compactColumns: TableProps.ColumnDefinition<BrokerSummary>[] = [
    {
      ...nameColumn,
      cell: (broker) => (
        <TwoLineCell
          primary={<BrokerName broker={broker} follow={follow} />}
          secondary={[ENGINE_LABEL, formatDate(broker.Created)]}
        />
      ),
    },
  ];

  const barActions: BarAction[] = [
    refreshAction(brokers),
    { id: "delete", text: "Delete", disabled: !selected.length, onClick: () => setDeleting(true) },
    { id: "create", text: "Create broker", primary: true, href: mqRoutes.createBroker },
  ];

  return (
    <div ref={ref}>
      <Table
        {...collectionProps}
        variant='full-page'
        selectionType='multi'
        ariaLabels={selectionLabels<BrokerSummary>("broker", (item) => item.BrokerName ?? "")}
        trackBy={ID_FIELD}
        items={items}
        loading={brokers.isLoading}
        loadingText='Loading brokers'
        columnDefinitions={compact ? compactColumns : wideColumns}
        wrapLines={compact}
        header={
          <Header
            variant='awsui-h1-sticky'
            counter={brokers.data ? `(${brokers.data.length})` : undefined}
            description={`RabbitMQ brokers. Region: ${region}.`}
            actions={<ActionBar compact={compact} actions={barActions} />}
          >
            Brokers
          </Header>
        }
        filter={
          <TextFilter
            {...filterProps}
            filteringPlaceholder='Find brokers by name'
            filteringAriaLabel='Find brokers by name'
            countText={`${filteredItemsCount ?? 0} matches`}
          />
        }
        pagination={<Pagination {...paginationProps} />}
      />
      {deleting && (
        <DeleteBrokersModal
          brokers={selected.map((broker) => ({ id: broker.BrokerId!, name: broker.BrokerName! }))}
          onDismiss={() => setDeleting(false)}
          onDone={finishDelete}
        />
      )}
    </div>
  );
}
