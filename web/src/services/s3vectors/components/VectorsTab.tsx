import { useState } from "react";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import { ActionBar, type BarAction, refreshAction } from "@shared/components";
import { BulkActionModal } from "@shared/components/modal";
import {
  emptyOrError,
  EmptyState,
  selectionLabels,
  Table,
  type TableProps,
} from "@shared/components/table";
import { useIsCompact, useOpenParam, useSplitPanel } from "@shared/hooks";
import { ITEM_LIST_WIDTH_PX } from "@shared/constants.ts";
import { type IndexRef, SEARCH_PARAMS, type VectorRow } from "@localconsole/core/s3vectors";
import { useDeleteVectors, useRefreshVectors, useVectorPages } from "../hooks/useVectors.ts";
import { metadataSummary, vectorKeyStyle } from "../vectorText.ts";
import { SimilarVectorsModal } from "./SimilarVectorsModal.tsx";
import { VectorPanelBody } from "./VectorPanelBody.tsx";

export function VectorsTab({ index }: { index: IndexRef }) {
  const { ref, compact } = useIsCompact(ITEM_LIST_WIDTH_PX);
  const { openId: openKey, href, open, close } = useOpenParam(SEARCH_PARAMS.vector);
  const pages = useVectorPages(index);
  const refresh = useRefreshVectors(index);
  const [pageIndex, setPageIndex] = useState(1);
  const [selected, setSelected] = useState<VectorRow>();
  const [findingSimilar, setFindingSimilar] = useState(false);
  const deleteVectors = useDeleteVectors(index);
  const [deleting, setDeleting] = useState(false);

  // The last page can come back empty when the one before it was exactly full
  const loaded = (pages.data?.pages ?? []).filter((page) => page.vectors.length > 0);
  // The page asked for is still loading, or went away in a refresh
  const currentPage = Math.max(1, Math.min(pageIndex, loaded.length));
  const rows = loaded[currentPage - 1]?.vectors ?? [];
  // A refresh can drop the selected vector
  const nothingSelected = !rows.some(({ key }) => key === selected?.key);

  useSplitPanel(
    openKey
      ? {
          header: openKey,
          onClose: close,
          body: <VectorPanelBody index={index} vectorKey={openKey} />,
        }
      : null,
  );

  const goTo = (page: number) => {
    setPageIndex(page);
    setSelected(undefined);
    if (page > loaded.length) pages.fetchNextPage();
  };

  const columns: TableProps.ColumnDefinition<VectorRow>[] = [
    {
      id: "key",
      header: "Key",
      isRowHeader: true,
      cell: ({ key }) => (
        <Link
          href={href(key)}
          onFollow={(event) => {
            event.preventDefault();
            open(key);
          }}
        >
          <span style={vectorKeyStyle} aria-current={key === openKey || undefined}>
            {/* Bold the open vector: Cloudscape's Table has no "open row" style */}
            {key === openKey ? <strong>{key}</strong> : key}
          </span>
        </Link>
      ),
    },
    { id: "metadata", header: "Metadata", cell: ({ metadata }) => metadataSummary(metadata) },
  ];

  const barActions: BarAction[] = [
    refreshAction({ isFetching: pages.isFetching, refetch: refresh }),
    {
      id: "similar",
      text: "Find similar",
      disabled: nothingSelected,
      onClick: () => setFindingSimilar(true),
    },
    {
      id: "delete",
      text: "Delete",
      disabled: nothingSelected,
      onClick: () => setDeleting(true),
    },
  ];

  return (
    <div ref={ref}>
      <Table
        selectionType='single'
        ariaLabels={selectionLabels<VectorRow>("vector", ({ key }) => key)}
        trackBy='key'
        items={rows}
        selectedItems={selected ? [selected] : []}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems[0])}
        loading={pages.isLoading}
        loadingText='Loading vectors'
        columnDefinitions={columns}
        wrapLines
        empty={emptyOrError(
          pages,
          <EmptyState
            title='No vectors'
            description='Your app writes them. Copy the code on the Connect your app tab to start.'
          />,
        )}
        header={
          <Header actions={<ActionBar compact={compact} actions={barActions} />}>Vectors</Header>
        }
        pagination={
          <Pagination
            currentPageIndex={currentPage}
            pagesCount={Math.max(1, loaded.length)}
            openEnd={pages.hasNextPage}
            disabled={pages.isFetchingNextPage}
            onChange={({ detail }) => goTo(detail.currentPageIndex)}
          />
        }
      />
      {findingSimilar && selected && (
        <SimilarVectorsModal
          index={index}
          vectorKey={selected.key}
          onDismiss={() => setFindingSimilar(false)}
        />
      )}
      {deleting && selected && (
        <BulkActionModal
          mutation={deleteVectors}
          items={[selected.key]}
          lines={[selected.key]}
          noun='vector'
          onDismiss={() => setDeleting(false)}
          onDone={() => {
            setDeleting(false);
            setSelected(undefined);
            if (openKey === selected.key) close();
          }}
        />
      )}
    </div>
  );
}
