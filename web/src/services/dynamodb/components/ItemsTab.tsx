import { selectionLabels } from "@shared/tableAriaLabels.ts";
import { useState, type ReactNode } from "react";
import { useCollection } from "@cloudscape-design/collection-hooks";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import CollectionPreferences from "@cloudscape-design/components/collection-preferences";
import type { ButtonDropdownProps } from "@cloudscape-design/components/button-dropdown";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import Pagination, { type PaginationProps } from "@cloudscape-design/components/pagination";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Table, { TwoLineCell, type TableProps } from "@shared/components/ResponsiveTable.tsx";
import type { TableDescription } from "@aws-sdk/client-dynamodb";
import { ActionBar, refreshAction, type BarAction } from "@shared/components/ActionBar.tsx";
import { BulkActionModal } from "@shared/components/BulkActionModal.tsx";
import { ListFilter } from "@shared/components/ListFilter.tsx";
import { EmptyState, emptyOrError, noMatchState } from "@shared/components/TableStates.tsx";
import { notifyOutcome } from "@shared/hooks/useNotify.ts";
import { DETAIL_SEPARATOR } from "@localconsole/core/shared";
import { ITEM_LIST_WIDTH_PX } from "@shared/constants.ts";
import { useFullWidth } from "@shared/hooks/useFullWidth.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { useTablePreferences } from "@shared/hooks/useTablePreferences.ts";
import {
  EMPTY_SEARCH,
  RESULT_SEPARATOR,
  cellText,
  isNestedValue,
  itemId,
  itemMatches,
  type Item,
  keyAttributesOf,
  keyLabel,
  keySchemaOf,
  type IndexKeys,
  resultSummary,
  searchSummary,
  type ItemSearchForm,
  toItemSearch,
} from "@localconsole/core/dynamodb";
import {
  useDeleteItems,
  useExportTable,
  useItemPages,
  type SearchRequest,
} from "../hooks/useItems.ts";
import { Figure, FigureHeader } from "@shared/components/Figure.tsx";
import { DeleteAllItemsModal } from "./DeleteAllItemsModal.tsx";
import { ImportModal } from "./ImportModal.tsx";
import { ItemEditorModal, type ItemEditorMode } from "./ItemEditorModal.tsx";
import { SearchForm } from "./SearchForm.tsx";

type ModalId = "edit" | "duplicate" | "create" | "delete" | "deleteAll" | "import";
const COMPACT_PREVIEW_ATTRIBUTES = 3;
const PREFERENCES_KEY_PREFIX = "dynamodb-items:";

const keyNamesOf = (keys: IndexKeys) => keyAttributesOf(keys).map((key) => key.name);

function columnNames(items: Item[], keys: IndexKeys) {
  const names = new Set(keyNamesOf(keys));
  for (const item of items) for (const name of Object.keys(item)) names.add(name);
  return [...names];
}

const isNumberColumn = (items: Item[], name: string) => {
  const present = items.filter((item) => item[name]);
  return present.length > 0 && present.every((item) => item[name].N !== undefined);
};

function ValueCell({ item, name }: { item: Item; name: string }) {
  const value = item[name];
  const quiet = !value || isNestedValue(value);
  return <Box color={quiet ? "text-body-secondary" : "inherit"}>{cellText(value)}</Box>;
}

interface Props {
  table: TableDescription;
}

export function ItemsTab({ table }: Props) {
  const tableName = table.TableName!;
  const tableKeys = keySchemaOf(table);
  const { ref, compact } = useIsCompact(ITEM_LIST_WIDTH_PX);
  useFullWidth();
  const [searchForm, setSearchForm] = useState<ItemSearchForm>(EMPTY_SEARCH);
  const [runId, setRunId] = useState(0);
  const [searchOpen, setSearchOpen] = useState(false);
  const [selected, setSelected] = useState<Item[]>([]);
  const [modal, setModal] = useState<{ id: ModalId; item?: Item } | null>(null);

  const preferences = useTablePreferences(`${PREFERENCES_KEY_PREFIX}${tableName}`);
  const search = toItemSearch(searchForm);
  const searchKeys = keySchemaOf(table, search.indexName);
  const request: SearchRequest = { search, keys: searchKeys, runId, limit: preferences.pageSize };
  const pages = useItemPages(tableName, request);
  const exportTable = useExportTable(tableName);
  const deleteItems = useDeleteItems(tableName, tableKeys);
  const loadedPages = pages.data?.pages ?? [];
  const items = loadedPages.flatMap((page) => page.items);
  const summary = searchSummary(tableName, search, searchKeys);
  const summaryLine = pages.data
    ? [summary, resultSummary(loadedPages)].join(RESULT_SEPARATOR)
    : summary;
  const hasConditions = search.mode === "query" || search.filters.length > 0;
  const closeModal = () => setModal(null);
  const single = selected.length === 1 ? selected[0] : undefined;

  const run = (form: ItemSearchForm) => {
    setSearchForm(form);
    setRunId((current) => current + 1);
    setSelected([]);
    actions.setFiltering("");
    setSearchOpen(false);
  };
  const reset = () => run(EMPTY_SEARCH);

  const exportAll = () =>
    exportTable.mutate(
      undefined,
      notifyOutcome({
        success: (count: number) => `Exported ${count.toLocaleString()} items from ${tableName}`,
        errorHeader: "Couldn't export",
      }),
    );

  const openItem = (item: Item) => (event: { preventDefault(): void }) => {
    event.preventDefault();
    setModal({ id: "edit", item });
  };

  const names = columnNames(items, tableKeys);
  const [partitionKeyName] = names;
  const keyLink = (item: Item, children: ReactNode) => (
    <Link href='#' onFollow={openItem(item)}>
      {children}
    </Link>
  );

  const wideColumns: TableProps.ColumnDefinition<Item>[] = names.map((name) => {
    const numeric = isNumberColumn(items, name);
    return {
      id: name,
      header: numeric ? <FigureHeader>{name}</FigureHeader> : name,
      isRowHeader: name === partitionKeyName,
      cell: (item) => {
        if (name === partitionKeyName) return keyLink(item, cellText(item[name]));
        return numeric && item[name] ? (
          <Figure>{cellText(item[name])}</Figure>
        ) : (
          <ValueCell item={item} name={name} />
        );
      },
    };
  });

  const columnOptions = names.map((name) => ({
    id: name,
    label: name,
    alwaysVisible: keyNamesOf(tableKeys).includes(name),
  }));

  const otherNames = names.filter((name) => !keyNamesOf(tableKeys).includes(name));
  const compactColumns: TableProps.ColumnDefinition<Item>[] = [
    {
      id: "item",
      header: keyNamesOf(tableKeys).join(DETAIL_SEPARATOR),
      isRowHeader: true,
      cell: (item) => (
        <TwoLineCell
          primary={keyLink(
            item,
            keyNamesOf(tableKeys)
              .map((name) => cellText(item[name]))
              .join(DETAIL_SEPARATOR),
          )}
          secondary={otherNames
            .filter((name) => item[name])
            .slice(0, COMPACT_PREVIEW_ATTRIBUTES)
            .map((name) => `${name} ${cellText(item[name])}`)}
        />
      ),
    },
  ];

  const barActions: BarAction[] = [
    refreshAction(pages),
    { id: "import", text: "Import", onClick: () => setModal({ id: "import" }) },
    { id: "export", text: "Export", loading: exportTable.isPending, onClick: exportAll },
    // Normal variant: the tab's primary button is Run in the search form
    {
      id: "create",
      text: "Create item",
      primary: true,
      quiet: true,
      onClick: () => setModal({ id: "create" }),
    },
  ];
  const menuItems: ButtonDropdownProps.Item[] = [
    { id: "edit", text: "Edit", disabled: !single },
    { id: "duplicate", text: "Duplicate", disabled: !single },
    { id: "delete", text: "Delete", disabled: !selected.length },
    { id: "deleteAll", text: "Delete all items" },
  ];
  const onMenuItemClick = (id: string) => setModal({ id: id as ModalId, item: single });

  const counter = pages.data
    ? `(${items.length.toLocaleString()}${pages.hasNextPage ? "+" : ""})`
    : undefined;
  const header = (
    <Header
      counter={counter}
      description={compact ? undefined : summaryLine}
      actions={
        <ActionBar
          compact={compact}
          actions={barActions}
          menuItems={menuItems}
          onMenuItemClick={onMenuItemClick}
        />
      }
    >
      Items
    </Header>
  );

  const loadMoreButton = (
    <Button loading={pages.isFetchingNextPage} onClick={() => pages.fetchNextPage()}>
      Load {preferences.pageSize} more
    </Button>
  );
  const emptyContent = pages.hasNextPage ? (
    // Filters apply after reading: this page has no match but the table still has unread items
    <EmptyState
      title={`No items matched in the first ${loadedPages.reduce((total, page) => total + page.scannedCount, 0).toLocaleString()} scanned.`}
      description='Load more to keep looking.'
      action={loadMoreButton}
    />
  ) : hasConditions ? (
    <EmptyState
      title='No items match these conditions.'
      action={<Button onClick={reset}>Reset</Button>}
    />
  ) : (
    <EmptyState
      title='This table is empty.'
      action={
        <Box>
          <Button onClick={() => setModal({ id: "create" })}>Create item</Button>{" "}
          <Button onClick={() => setModal({ id: "import" })}>Import</Button>
        </Box>
      }
    />
  );

  const {
    items: visibleItems,
    actions,
    collectionProps,
    filterProps,
    filteredItemsCount,
    paginationProps,
  } = useCollection(items, {
    filtering: {
      empty: emptyOrError(pages, emptyContent),
      noMatch: noMatchState(() => actions.setFiltering(""), pages.hasNextPage && loadMoreButton),
      filteringFunction: itemMatches,
    },
    pagination: { pageSize: preferences.pageSize },
  });

  /** A loaded page can add few or no matching rows; the collection falls back to page 1 for a page it lacks. */
  const loadNextPage: PaginationProps["onNextPageClick"] = async ({ detail }) => {
    if (detail.requestedPageAvailable) return;
    const { data } = await pages.fetchNextPage();
    const matches = (data?.pages ?? [])
      .flatMap((page) => page.items)
      .filter((item) => itemMatches(item, filterProps.filteringText));
    const pagesCount = Math.ceil(matches.length / preferences.pageSize);
    if (detail.requestedPageIndex <= pagesCount) actions.setCurrentPage(detail.requestedPageIndex);
  };

  const searchPanel = (
    <SearchForm
      key={runId}
      table={table}
      initial={searchForm}
      running={pages.isFetching && !pages.isFetchingNextPage}
      onRun={run}
      onReset={reset}
    />
  );
  const collapsedSearch = (
    <Container>
      <SpaceBetween direction='horizontal' size='xs' alignItems='center'>
        <Box>{summaryLine}</Box>
        <Button onClick={() => setSearchOpen(true)}>Edit search</Button>
      </SpaceBetween>
    </Container>
  );

  return (
    <div ref={ref}>
      <SpaceBetween size='l'>
        {compact && !searchOpen ? collapsedSearch : searchPanel}
        <Table
          {...collectionProps}
          variant='container'
          selectionType='multi'
          ariaLabels={selectionLabels<Item>("item", (item) => itemId(item, tableKeys))}
          trackBy={(item) => itemId(item, tableKeys)}
          items={visibleItems}
          selectedItems={selected}
          onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
          loading={pages.isLoading}
          loadingText='Loading items'
          columnDefinitions={compact ? compactColumns : wideColumns}
          columnDisplay={compact ? undefined : preferences.columnDisplay(names)}
          stickyColumns={compact ? undefined : { first: 1 }}
          stickyHeader
          wrapLines={compact}
          header={header}
          filter={
            <ListFilter {...filterProps} label='Find in loaded items' count={filteredItemsCount} />
          }
          pagination={
            <Pagination
              {...paginationProps}
              openEnd={pages.hasNextPage}
              disabled={pages.isFetchingNextPage}
              onNextPageClick={loadNextPage}
            />
          }
          preferences={
            <CollectionPreferences
              {...preferences.preferencesProps(compact ? undefined : columnOptions)}
            />
          }
        />
      </SpaceBetween>

      {(modal?.id === "create" || modal?.id === "edit" || modal?.id === "duplicate") && (
        <ItemEditorModal
          table={table}
          mode={modal.id as ItemEditorMode}
          item={modal.item}
          onDismiss={closeModal}
        />
      )}
      {modal?.id === "delete" && (
        <BulkActionModal
          mutation={deleteItems}
          items={selected}
          lines={selected.map((item) => keyLabel(item, tableKeys))}
          noun='item'
          onDismiss={closeModal}
          onDone={() => {
            closeModal();
            setSelected([]);
          }}
        >
          <Alert type='warning'>This can&apos;t be undone.</Alert>
        </BulkActionModal>
      )}
      {modal?.id === "deleteAll" && (
        <DeleteAllItemsModal
          table={tableName}
          keys={tableKeys}
          onDismiss={closeModal}
          onDone={() => {
            closeModal();
            setSelected([]);
          }}
        />
      )}
      {modal?.id === "import" && <ImportModal table={table} onDismiss={closeModal} />}
    </div>
  );
}
