import { useSearchParams } from "react-router";
import {
  useCollection,
  type UseCollectionOptions,
  type UseCollectionResult,
} from "@cloudscape-design/collection-hooks";
import { noMatchState } from "../components/table/TableStates.tsx";
import { usePageSize } from "../settings.ts";

const COLLECTION_PARAMS = { filter: "q", sort: "sort", descending: "desc", page: "page" };
const DESCENDING_VALUE = "1";
const FIRST_PAGE = 1;

interface CollectionParams {
  filteringText: string;
  sortingField?: string;
  sortingDescending: boolean;
  currentPageIndex: number;
}

export function parseCollectionParams(
  params: URLSearchParams,
  filterParam = COLLECTION_PARAMS.filter,
): CollectionParams {
  const page = Number(params.get(COLLECTION_PARAMS.page));

  return {
    filteringText: params.get(filterParam) ?? "",
    sortingField: params.get(COLLECTION_PARAMS.sort) || undefined,
    sortingDescending: params.get(COLLECTION_PARAMS.descending) === DESCENDING_VALUE,
    currentPageIndex: Number.isInteger(page) && page > FIRST_PAGE ? page : FIRST_PAGE,
  };
}

export function useCollectionParams<T>(
  allItems: readonly T[],
  options: UseCollectionOptions<T>,
  filterParam = COLLECTION_PARAMS.filter,
): UseCollectionResult<T> {
  const [searchParams, setSearchParams] = useSearchParams();
  const params = parseCollectionParams(searchParams, filterParam);
  const pageSize = usePageSize();

  const collection = useCollection(allItems, {
    ...options,
    filtering: options.filtering && {
      noMatch: noMatchState(() => actions.setFiltering("")),
      ...options.filtering,
      defaultFilteringText: params.filteringText,
    },
    sorting:
      options.sorting && params.sortingField
        ? {
            ...options.sorting,
            defaultState: {
              sortingColumn: { sortingField: params.sortingField },
              isDescending: params.sortingDescending,
            },
          }
        : options.sorting,
    pagination: {
      pageSize,
      ...options.pagination,
      defaultPage: params.currentPageIndex,
    },
  });

  const write = (changes: Record<string, string | undefined>) =>
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        for (const [name, value] of Object.entries(changes)) {
          if (value) next.set(name, value);
          else next.delete(name);
        }
        return next;
      },
      { replace: true },
    );

  const actions: UseCollectionResult<T>["actions"] = {
    ...collection.actions,
    setFiltering(filteringText) {
      collection.actions.setFiltering(filteringText);
      write({ [filterParam]: filteringText, [COLLECTION_PARAMS.page]: undefined });
    },
    setSorting(state) {
      collection.actions.setSorting(state);
      write({
        [COLLECTION_PARAMS.sort]: state.sortingColumn.sortingField,
        [COLLECTION_PARAMS.descending]: state.isDescending ? DESCENDING_VALUE : undefined,
        [COLLECTION_PARAMS.page]: undefined,
      });
    },
    setCurrentPage(pageIndex) {
      collection.actions.setCurrentPage(pageIndex);
      write({ [COLLECTION_PARAMS.page]: pageIndex > FIRST_PAGE ? String(pageIndex) : undefined });
    },
  };

  return {
    ...collection,
    actions,
    collectionProps: {
      ...collection.collectionProps,
      onSortingChange:
        collection.collectionProps.onSortingChange && (({ detail }) => actions.setSorting(detail)),
    },
    filterProps: {
      ...collection.filterProps,
      onChange: ({ detail }) => actions.setFiltering(detail.filteringText),
    },
    paginationProps: {
      ...collection.paginationProps,
      onChange: ({ detail }) => actions.setCurrentPage(detail.currentPageIndex),
    },
  };
}
