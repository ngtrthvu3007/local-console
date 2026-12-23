import { RegionName } from "@shared/components/RegionName.tsx";
import { ListHeader } from "@shared/components/ListHeader.tsx";
import { useState } from "react";
import { useCollectionParams } from "@shared/hooks/useCollectionParams.ts";
import Button from "@cloudscape-design/components/button";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import Table, { type TableProps } from "@shared/components/ResponsiveTable.tsx";
import { ListFilter } from "@shared/components/ListFilter.tsx";
import { ActionBar, refreshAction, type BarAction } from "@shared/components/ActionBar.tsx";
import { EmptyState, emptyOrError } from "@shared/components/TableStates.tsx";
import { NOT_AVAILABLE } from "@localconsole/core/shared";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useHelpPanel } from "@shared/hooks/useHelpPanel.ts";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { useOpenParam } from "@shared/hooks/useOpenParam.ts";
import { useSplitPanel } from "@shared/hooks/useSplitPanel.ts";
import { selectionLabels } from "@shared/tableAriaLabels.ts";
import { AddDestinationModal } from "../components/AddDestinationModal.tsx";
import { DeleteDestinationModal } from "../components/DeleteDestinationModal.tsx";
import { ConfigurationSetPanel } from "../components/ConfigurationSetPanel.tsx";
import { CreateConfigurationSetModal } from "../components/CreateConfigurationSetModal.tsx";
import { DeleteConfigurationSetsModal } from "../components/DeleteConfigurationSetsModal.tsx";
import { toInput, DESTINATION_KIND_LABELS, SEARCH_PARAMS, sesRoutes } from "@localconsole/core/ses";
import { useAllEventDestinations, useConfigurationSets } from "../hooks/useConfigurationSets.ts";
import { useIdentityConfigurationSets } from "../hooks/useIdentities.ts";
import { sesBaseCrumbs } from "../routes.ts";
import { SesHelp } from "../help.tsx";

interface SetRow {
  name: string;
}

const crumbs = [
  ...sesBaseCrumbs,
  { text: "Configuration sets", href: sesRoutes.configurationSets },
];
const ITEM_SEPARATOR = "; ";

export function ConfigurationSets() {
  useBreadcrumbs(crumbs);
  useHelpPanel(SesHelp);
  const { region } = useLoadedConfig();
  const { ref, compact } = useIsCompact();
  const opened = useOpenParam(SEARCH_PARAMS.configurationSet);
  const sets = useConfigurationSets();
  const rows: SetRow[] = (sets.data ?? []).map((name) => ({ name }));
  const destinations = useAllEventDestinations(sets.data ?? []);
  const defaults = useIdentityConfigurationSets();
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<string[] | null>(null);
  const [destinationModal, setDestinationModal] = useState<
    { kind: "add" } | { kind: "delete"; destination: string } | null
  >(null);

  const usedBy = new Map<string, string[]>();
  for (const [identity, set] of defaults)
    if (set) usedBy.set(set, [...(usedBy.get(set) ?? []), identity]);

  const openName = sets.data?.find((name) => name === opened.openId);

  const emptyState = emptyOrError(
    sets,
    <EmptyState
      title='No configuration sets'
      description='A configuration set sends the events of your mail to an SNS topic or an event bus.'
      action={<Button onClick={() => setCreating(true)}>Create configuration set</Button>}
    />,
  );
  const { items, collectionProps, filterProps, filteredItemsCount, paginationProps, actions } =
    useCollectionParams<SetRow>(rows, {
      filtering: { empty: emptyState, fields: ["name"] },
      sorting: { defaultState: { sortingColumn: { sortingField: "name" } } },
      selection: { trackBy: "name" },
    });
  const selected = collectionProps.selectedItems ?? [];

  useSplitPanel(
    openName
      ? {
          header: openName,
          description: (
            <>
              Events of mail sent with this configuration set.
              <br />
              Region: <RegionName region={region} />.
            </>
          ),
          onClose: opened.close,
          body: (
            <ConfigurationSetPanel
              key={openName}
              name={openName}
              onAdd={() => setDestinationModal({ kind: "add" })}
              onDelete={(destination) => setDestinationModal({ kind: "delete", destination })}
            />
          ),
        }
      : null,
  );

  const summary = (name: string) => {
    const list = destinations.get(name);
    if (!list) return NOT_AVAILABLE;
    if (!list.length) return "None";
    return list
      .map((destination) => {
        const target = toInput(destination);
        return `${destination.Name}${target ? ` → ${DESTINATION_KIND_LABELS[target.kind]}` : ""}`;
      })
      .join(ITEM_SEPARATOR);
  };

  const columns: TableProps.ColumnDefinition<SetRow>[] = [
    {
      id: "name",
      header: "Name",
      sortingField: "name",
      isRowHeader: true,
      cell: ({ name }) => (
        <Link
          href={opened.href(name)}
          onFollow={(event) => {
            event.preventDefault();
            opened.open(name);
          }}
        >
          {name === openName ? <strong>{name}</strong> : name}
        </Link>
      ),
    },
    { id: "destinations", header: "Event destinations", cell: ({ name }) => summary(name) },
    {
      id: "usedBy",
      header: "Used by (identities)",
      cell: ({ name }) => usedBy.get(name)?.join(", ") ?? NOT_AVAILABLE,
    },
  ];

  const barActions: BarAction[] = [
    refreshAction(sets),
    {
      id: "delete",
      text: "Delete",
      disabled: !selected.length,
      onClick: () => setDeleting(selected.map((row) => row.name)),
    },
    {
      id: "create",
      text: "Create configuration set",
      primary: true,
      onClick: () => setCreating(true),
    },
  ];

  const finishDelete = (names: string[]) => {
    setDeleting(null);
    actions.setSelectedItems([]);
    if (openName && names.includes(openName)) opened.close();
  };

  return (
    <div ref={ref}>
      <Table
        {...collectionProps}
        variant='full-page'
        selectionType='multi'
        ariaLabels={selectionLabels<SetRow>("configuration set", (item) => item.name)}
        trackBy='name'
        items={items}
        loading={sets.isLoading}
        loadingText='Loading configuration sets'
        columnDefinitions={columns}
        wrapLines={compact}
        header={
          <ListHeader
            title='Configuration sets'
            count={sets.data?.length}
            description='Send the events of your mail (send, delivery, bounce, complaint) to an SNS topic or an event bus.'
            actions={<ActionBar compact={compact} actions={barActions} />}
          />
        }
        filter={
          <ListFilter {...filterProps} label='Find configuration sets' count={filteredItemsCount} />
        }
        pagination={<Pagination {...paginationProps} />}
      />
      {creating && (
        <CreateConfigurationSetModal onDismiss={() => setCreating(false)} onCreated={opened.open} />
      )}
      {openName && destinationModal?.kind === "add" && (
        <AddDestinationModal set={openName} onDismiss={() => setDestinationModal(null)} />
      )}
      {openName && destinationModal?.kind === "delete" && (
        <DeleteDestinationModal
          set={openName}
          destination={destinationModal.destination}
          onDismiss={() => setDestinationModal(null)}
        />
      )}
      {deleting && (
        <DeleteConfigurationSetsModal
          names={deleting}
          usedBy={usedBy}
          onDismiss={() => setDeleting(null)}
          onDone={finishDelete}
        />
      )}
    </div>
  );
}
