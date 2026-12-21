import { RegionName } from "@shared/components/RegionName.tsx";
import { PinServiceButton } from "@shared/components/PinServiceButton.tsx";
import { useState } from "react";
import { useCollectionParams } from "@shared/hooks/useCollectionParams.ts";
import Button from "@cloudscape-design/components/button";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import { ListFilter } from "@shared/components/ListFilter.tsx";
import { StatusBadge } from "@shared/components/StatusBadge.tsx";
import { ActionBar, refreshAction, type BarAction } from "@shared/components/ActionBar.tsx";
import { Figure, FigureHeader } from "@shared/components/Figure.tsx";
import Table, { TwoLineCell, type TableProps } from "@shared/components/ResponsiveTable.tsx";
import { KinesisClient, ListStreamsCommand } from "@aws-sdk/client-kinesis";
import { countIn } from "@shared/aws.ts";
import { EmptyState, emptyOrError, type OtherRegions } from "@shared/components/TableStates.tsx";
import { NOT_AVAILABLE, pluralize } from "@localconsole/core/shared";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useHelpPanel } from "@shared/hooks/useHelpPanel.ts";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { useFollow } from "@shared/hooks/useFollow.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { selectionLabels } from "@shared/tableAriaLabels.ts";
import { DeleteStreamsModal } from "../components/DeleteStreamsModal.tsx";
import { KinesisHelp } from "../help.tsx";
import { useStreams, type StreamRow } from "../hooks/useStreams.ts";
import { streamModeLabel, kinesisRoutes } from "@localconsole/core/kinesis";
import { kinesisBaseCrumbs } from "../routes.ts";
import { STREAM_STATUS_STYLES } from "../constants.ts";

const NAME_FIELD = "name";

const openShardsText = (stream: StreamRow) =>
  stream.openShards === undefined ? NOT_AVAILABLE : pluralize(stream.openShards, "open shard");

const streamsElsewhere: OtherRegions = {
  noun: "data stream",
  count: countIn(
    KinesisClient,
    async (kinesis) => (await kinesis.send(new ListStreamsCommand({}))).StreamNames?.length ?? 0,
  ),
};

export function StreamList() {
  useBreadcrumbs(kinesisBaseCrumbs);
  useHelpPanel(KinesisHelp);
  const follow = useFollow();
  const { ref, compact } = useIsCompact();
  const { region } = useLoadedConfig();
  const streams = useStreams();
  const [deleting, setDeleting] = useState(false);

  const createButton = (
    <Button variant='primary' href={kinesisRoutes.createStream} onFollow={follow}>
      Create data stream
    </Button>
  );

  const { items, collectionProps, filterProps, paginationProps, filteredItemsCount, actions } =
    useCollectionParams<StreamRow>(streams.data ?? [], {
      filtering: {
        empty: emptyOrError(
          streams,
          <EmptyState
            title='No data streams'
            otherRegions={streamsElsewhere}
            description={<>You don't have any data streams in <RegionName region={region} />.</>}
            action={createButton}
          />,
        ),
      },
      sorting: { defaultState: { sortingColumn: { sortingField: NAME_FIELD } } },
      selection: { trackBy: NAME_FIELD },
    });

  const selected = collectionProps.selectedItems ?? [];
  const finishDelete = () => {
    setDeleting(false);
    actions.setSelectedItems([]);
  };

  const nameLink = (stream: StreamRow) => (
    <Link href={kinesisRoutes.stream(stream.name)} onFollow={follow}>
      {stream.name}
    </Link>
  );
  const nameColumn: TableProps.ColumnDefinition<StreamRow> = {
    id: "name",
    header: "Data stream name",
    sortingField: NAME_FIELD,
    isRowHeader: true,
    cell: nameLink,
  };
  const statusColumn: TableProps.ColumnDefinition<StreamRow> = {
    id: "status",
    header: "Status",
    cell: (stream) => <StatusBadge status={stream.status} styles={STREAM_STATUS_STYLES} />,
  };

  const wideColumns: TableProps.ColumnDefinition<StreamRow>[] = [
    nameColumn,
    statusColumn,
    { id: "mode", header: "Capacity mode", cell: (stream) => streamModeLabel(stream.mode) },
    {
      id: "shards",
      header: <FigureHeader>Open shards</FigureHeader>,
      sortingField: "openShards",
      cell: (stream) => <Figure>{stream.openShards ?? NOT_AVAILABLE}</Figure>,
    },
  ];
  const compactColumns: TableProps.ColumnDefinition<StreamRow>[] = [
    {
      ...nameColumn,
      cell: (stream) => (
        <TwoLineCell
          primary={nameLink(stream)}
          secondary={[streamModeLabel(stream.mode), openShardsText(stream)]}
        />
      ),
    },
    statusColumn,
  ];

  const barActions: BarAction[] = [
    refreshAction(streams),
    { id: "delete", text: "Delete", disabled: !selected.length, onClick: () => setDeleting(true) },
    { id: "create", text: "Create data stream", primary: true, href: kinesisRoutes.createStream },
  ];

  const header = (
    <Header
      variant='awsui-h1-sticky'
      info={<PinServiceButton />}
      counter={streams.data ? `(${streams.data.length})` : undefined}
      description={<>Data streams keep records in order per shard for your consumers.<br />Region: <RegionName region={region} />.</>}
      actions={<ActionBar compact={compact} actions={barActions} />}
    >
      Data streams
    </Header>
  );

  return (
    <div ref={ref}>
      <Table
        {...collectionProps}
        variant='full-page'
        selectionType='multi'
        ariaLabels={selectionLabels<StreamRow>("data stream", (item) => item.name)}
        trackBy={NAME_FIELD}
        items={items}
        loading={streams.isLoading}
        loadingText='Loading data streams'
        columnDefinitions={compact ? compactColumns : wideColumns}
        wrapLines={compact}
        header={header}
        filter={
          <ListFilter
            {...filterProps}
            label='Find data streams by name'
            count={filteredItemsCount}
          />
        }
        pagination={<Pagination {...paginationProps} />}
      />
      {deleting && (
        <DeleteStreamsModal
          streams={selected}
          onDismiss={() => setDeleting(false)}
          onDone={finishDelete}
        />
      )}
    </div>
  );
}
