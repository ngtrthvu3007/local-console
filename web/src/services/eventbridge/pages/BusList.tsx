import { RegionName } from "@shared/components/RegionName.tsx";
import { PinServiceButton } from "@shared/components/PinServiceButton.tsx";
import { useState } from "react";
import { useCollectionParams } from "@shared/hooks/useCollectionParams.ts";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import { ActionBar, refreshAction, type BarAction } from "@shared/components/ActionBar.tsx";
import { copyable } from "@shared/components/CopyButton.tsx";
import { ListFilter } from "@shared/components/ListFilter.tsx";
import Table, { TwoLineCell, type TableProps } from "@shared/components/ResponsiveTable.tsx";
import { EmptyState, emptyOrError } from "@shared/components/TableStates.tsx";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useHelpPanel } from "@shared/hooks/useHelpPanel.ts";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { useFollow } from "@shared/hooks/useFollow.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { selectionLabels } from "@shared/tableAriaLabels.ts";
import { type Bus, DEFAULT_BUS_NAME, eventbridgeRoutes } from "@localconsole/core/eventbridge";
import { CreateBusModal } from "../components/CreateBusModal.tsx";
import { EventBridgeHelp } from "../help.tsx";
import { DeleteBusesModal } from "../components/DeleteBusesModal.tsx";
import { SendEventsModal } from "../components/SendEventsModal.tsx";
import { useBuses } from "../hooks/useBuses.ts";
import { busesCrumbs } from "../routes.ts";

const NAME_FIELD = "name";

type Modal = "create" | "delete" | "send" | null;

export function BusList() {
  useBreadcrumbs(busesCrumbs);
  useHelpPanel(EventBridgeHelp);
  const follow = useFollow();
  const { ref, compact } = useIsCompact();
  const { region } = useLoadedConfig();
  const buses = useBuses();
  const [modal, setModal] = useState<Modal>(null);

  const { items, collectionProps, filterProps, paginationProps, filteredItemsCount, actions } =
    useCollectionParams<Bus>(buses.data ?? [], {
      filtering: {
        empty: emptyOrError(buses, <EmptyState title='No event buses' />),
      },
      sorting: { defaultState: { sortingColumn: { sortingField: NAME_FIELD } } },
      selection: { trackBy: NAME_FIELD },
    });

  const selected = collectionProps.selectedItems ?? [];
  const finishDelete = () => {
    setModal(null);
    actions.setSelectedItems([]);
  };

  const nameLink = (bus: Bus) => (
    <Link href={eventbridgeRoutes.rules(bus.name)} onFollow={follow}>
      {bus.name}
    </Link>
  );
  const nameColumn: TableProps.ColumnDefinition<Bus> = {
    id: "name",
    header: "Name",
    sortingField: NAME_FIELD,
    isRowHeader: true,
    cell: (bus) => nameLink(bus),
  };
  const arnColumn: TableProps.ColumnDefinition<Bus> = {
    id: "arn",
    header: "ARN",
    cell: (bus) => copyable(bus.arn),
  };
  const compactColumns: TableProps.ColumnDefinition<Bus>[] = [
    {
      ...nameColumn,
      cell: (bus) => <TwoLineCell primary={nameLink(bus)} secondary={bus.arn} />,
    },
  ];

  const barActions: BarAction[] = [
    refreshAction(buses),
    {
      id: "delete",
      text: "Delete",
      disabled: !selected.length,
      onClick: () => setModal("delete"),
    },
    { id: "send", text: "Send events", onClick: () => setModal("send") },
    { id: "create", text: "Create event bus", primary: true, onClick: () => setModal("create") },
  ];

  const header = (
    <Header
      variant='awsui-h1-sticky'
      info={<PinServiceButton />}
      counter={buses.data ? `(${buses.data.length})` : undefined}
      description={<>Buses receive events and route them to rules.<br />Region: <RegionName region={region} />.</>}
      actions={<ActionBar compact={compact} actions={barActions} />}
    >
      Event buses
    </Header>
  );

  return (
    <div ref={ref}>
      <Table
        {...collectionProps}
        variant='full-page'
        selectionType='multi'
        ariaLabels={selectionLabels<Bus>("event bus", (bus) => bus.name)}
        trackBy={NAME_FIELD}
        isItemDisabled={(bus) => bus.name === DEFAULT_BUS_NAME}
        items={items}
        loading={buses.isLoading}
        loadingText='Loading event buses'
        columnDefinitions={compact ? compactColumns : [nameColumn, arnColumn]}
        wrapLines={compact}
        header={header}
        filter={
          <ListFilter
            {...filterProps}
            label='Find event buses by name'
            count={filteredItemsCount}
          />
        }
        pagination={<Pagination {...paginationProps} />}
      />
      {modal === "create" && <CreateBusModal onDismiss={() => setModal(null)} />}
      {modal === "send" && <SendEventsModal onDismiss={() => setModal(null)} />}
      {modal === "delete" && (
        <DeleteBusesModal buses={selected} onDismiss={() => setModal(null)} onDone={finishDelete} />
      )}
    </div>
  );
}
