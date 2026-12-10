import { useCollectionParams } from "@shared/hooks/useCollectionParams.ts";
import type { GraphqlApi } from "@aws-sdk/client-appsync";
import Button from "@cloudscape-design/components/button";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import TextFilter from "@cloudscape-design/components/text-filter";
import { ActionBar, refreshAction, type BarAction } from "@shared/components/ActionBar.tsx";
import { copyable } from "@shared/components/CopyButton.tsx";
import Table, { TwoLineCell, type TableProps } from "@shared/components/ResponsiveTable.tsx";
import { AppSyncClient, ListGraphqlApisCommand } from "@aws-sdk/client-appsync";
import { countIn } from "@shared/aws.ts";
import {
  EmptyState,
  emptyOrError,
  noMatchState,
  type OtherRegions,
} from "@shared/components/TableStates.tsx";
import { NOT_AVAILABLE } from "@localconsole/core/shared";
import { TABLE_PAGE_SIZE } from "@shared/constants.ts";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { useFollow } from "@shared/hooks/useFollow.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { selectionLabels } from "@shared/tableAriaLabels.ts";
import { authLabel, localEndpoint, appsyncRoutes } from "@localconsole/core/appsync";
import { useApiActions } from "../components/ApiActions.tsx";
import { useApis } from "../hooks/useApis.ts";
import { appsyncBaseCrumbs } from "../routes.ts";

const ID_FIELD = "apiId";
const NAME_FIELD = "name";

const matchesText = (api: GraphqlApi, text: string) => {
  const query = text.toLowerCase();
  return [api.name ?? "", api.apiId ?? ""].some((value) => value.toLowerCase().includes(query));
};

const apisElsewhere: OtherRegions = {
  noun: "API",
  count: countIn(
    AppSyncClient,
    async (appsync) =>
      (await appsync.send(new ListGraphqlApisCommand({}))).graphqlApis?.length ?? 0,
  ),
};

export function ApiList() {
  useBreadcrumbs(appsyncBaseCrumbs);
  const follow = useFollow();
  const { ref, compact } = useIsCompact();
  const { flociPublicUrl } = useLoadedConfig();
  const apis = useApis();

  const createButton = (
    <Button href={appsyncRoutes.createApi} onFollow={follow}>
      Create API
    </Button>
  );

  const { items, collectionProps, filterProps, paginationProps, filteredItemsCount, actions } =
    useCollectionParams<GraphqlApi>(apis.data ?? [], {
      filtering: {
        empty: emptyOrError(
          apis,
          <EmptyState
            title='No APIs'
            otherRegions={apisElsewhere}
            description='Create an API, or deploy one with CDK, then refresh.'
            action={createButton}
          />,
        ),
        noMatch: noMatchState(() => actions.setFiltering("")),
        filteringFunction: matchesText,
      },
      sorting: { defaultState: { sortingColumn: { sortingField: NAME_FIELD } } },
      pagination: { pageSize: TABLE_PAGE_SIZE },
      selection: { trackBy: ID_FIELD },
    });

  // selectedItems keeps the stale row after a refetch; read the fresh one
  const selectedId = collectionProps.selectedItems?.[0]?.apiId;
  const apiActions = useApiActions(apis.data?.find((api) => api.apiId === selectedId));

  const nameCell = (api: GraphqlApi) => (
    <Link href={appsyncRoutes.api(api.apiId ?? "")} onFollow={follow}>
      {api.name}
    </Link>
  );
  const nameColumn: TableProps.ColumnDefinition<GraphqlApi> = {
    id: "name",
    header: "Name",
    isRowHeader: true,
    sortingField: NAME_FIELD,
    cell: nameCell,
  };
  const authColumn: TableProps.ColumnDefinition<GraphqlApi> = {
    id: "auth",
    header: "Authorization",
    cell: (api) => authLabel(api.authenticationType),
  };

  const wideColumns: TableProps.ColumnDefinition<GraphqlApi>[] = [
    nameColumn,
    { id: "id", header: "API ID", cell: (api) => api.apiId },
    authColumn,
    {
      id: "endpoint",
      header: "GraphQL endpoint",
      cell: (api) =>
        api.uris?.GRAPHQL
          ? copyable(localEndpoint(flociPublicUrl, api.uris.GRAPHQL))
          : NOT_AVAILABLE,
    },
  ];

  const compactColumns: TableProps.ColumnDefinition<GraphqlApi>[] = [
    {
      ...nameColumn,
      cell: (api) => (
        <TwoLineCell
          primary={nameCell(api)}
          secondary={[api.apiId, authLabel(api.authenticationType)]}
        />
      ),
    },
  ];

  const barActions: BarAction[] = [
    refreshAction(apis),
    { id: "create", text: "Create API", primary: true, href: appsyncRoutes.createApi },
  ];

  const header = (
    <Header
      variant='awsui-h1-sticky'
      counter={apis.data ? `(${apis.data.length})` : undefined}
      description='GraphQL APIs in Floci. Run queries against them on the API page.'
      actions={
        <ActionBar
          compact={compact}
          actions={barActions}
          menuItems={apiActions.menuItems}
          onMenuItemClick={apiActions.onMenuItemClick}
        />
      }
    >
      APIs
    </Header>
  );

  return (
    <div ref={ref}>
      <Table
        {...collectionProps}
        variant='full-page'
        selectionType='single'
        ariaLabels={selectionLabels<GraphqlApi>("API", (api) => api.name ?? "")}
        trackBy={ID_FIELD}
        items={items}
        loading={apis.isLoading}
        loadingText='Loading APIs'
        columnDefinitions={compact ? compactColumns : wideColumns}
        wrapLines={compact}
        header={header}
        filter={
          <TextFilter
            {...filterProps}
            filteringPlaceholder='Find APIs by name or ID'
            filteringAriaLabel='Find APIs by name or ID'
            countText={`${filteredItemsCount ?? 0} matches`}
          />
        }
        pagination={<Pagination {...paginationProps} />}
      />
      {apiActions.modal}
    </div>
  );
}
