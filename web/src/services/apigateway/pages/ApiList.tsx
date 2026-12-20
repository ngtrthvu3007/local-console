import { RegionName } from "@shared/components/RegionName.tsx";
import { PinServiceButton } from "@shared/components/PinServiceButton.tsx";
import { useState } from "react";
import { useCollectionParams } from "@shared/hooks/useCollectionParams.ts";
import Alert from "@cloudscape-design/components/alert";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import { ActionBar, refreshAction, type BarAction } from "@shared/components/ActionBar.tsx";
import { ListFilter } from "@shared/components/ListFilter.tsx";
import Table, { type TableProps } from "@shared/components/ResponsiveTable.tsx";
import { APIGatewayClient, GetRestApisCommand } from "@aws-sdk/client-api-gateway";
import { ApiGatewayV2Client, GetApisCommand } from "@aws-sdk/client-apigatewayv2";
import { countIn } from "@shared/aws.ts";
import { EmptyState, emptyOrError, type OtherRegions } from "@shared/components/TableStates.tsx";
import { errorMessage, formatDate } from "@localconsole/core/shared";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useHelpPanel } from "@shared/hooks/useHelpPanel.ts";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { useFollow } from "@shared/hooks/useFollow.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { selectionLabels } from "@shared/tableAriaLabels.ts";
import { type ApiRow, apigatewayRoutes } from "@localconsole/core/apigateway";
import { DeleteApiModal } from "../components/DeleteApiModal.tsx";
import { ApiGatewayHelp } from "../help.tsx";
import { useApis } from "../hooks/useApis.ts";
import { apigatewayBaseCrumbs } from "../routes.ts";

const NAME_FIELD = "name";
// REST and HTTP APIs can share an ID, so the selection key includes the version
const rowKey = (api: ApiRow) => `${api.version}/${api.id}`;

const countRestApis = countIn(
  APIGatewayClient,
  async (v1) => (await v1.send(new GetRestApisCommand({}))).items?.length ?? 0,
);
const countHttpApis = countIn(
  ApiGatewayV2Client,
  async (v2) => (await v2.send(new GetApisCommand({}))).Items?.length ?? 0,
);

const apisElsewhere: OtherRegions = {
  noun: "API",
  count: async (region) => {
    const [rest, http] = await Promise.all(
      [countRestApis, countHttpApis].map((count) => count(region).catch(() => 0)),
    );
    return rest + http;
  },
};

export function ApiList() {
  useBreadcrumbs(apigatewayBaseCrumbs);
  useHelpPanel(ApiGatewayHelp);
  const follow = useFollow();
  const { ref, compact } = useIsCompact();
  const { region } = useLoadedConfig();
  const apis = useApis();
  const [deleting, setDeleting] = useState(false);

  const emptyState = emptyOrError(
    apis,
    <EmptyState
      title='No APIs'
      otherRegions={apisElsewhere}
      description={<>You don't have any APIs in <RegionName region={region} />.</>}
    />,
  );

  const { items, collectionProps, filterProps, paginationProps, filteredItemsCount, actions } =
    useCollectionParams<ApiRow>(apis.data?.rows ?? [], {
      filtering: {
        empty: emptyState,
      },
      sorting: { defaultState: { sortingColumn: { sortingField: NAME_FIELD } } },
      selection: { trackBy: rowKey },
    });

  const selected = collectionProps.selectedItems?.[0];
  const finishDelete = () => {
    setDeleting(false);
    actions.setSelectedItems([]);
  };

  const nameColumn: TableProps.ColumnDefinition<ApiRow> = {
    id: "name",
    header: "Name",
    sortingField: NAME_FIELD,
    isRowHeader: true,
    cell: (api) => (
      <Link href={apigatewayRoutes.api(api.version, api.id)} onFollow={follow}>
        {api.name}
      </Link>
    ),
  };
  const typeColumn: TableProps.ColumnDefinition<ApiRow> = {
    id: "type",
    header: "Type",
    sortingField: "type",
    cell: (api) => api.type,
  };
  const wideColumns: TableProps.ColumnDefinition<ApiRow>[] = [
    nameColumn,
    typeColumn,
    { id: "id", header: "ID", cell: (api) => api.id },
    {
      id: "created",
      header: "Created",
      sortingField: "created",
      cell: (api) => formatDate(api.created),
    },
  ];
  const compactColumns = [nameColumn, typeColumn];

  const barActions: BarAction[] = [
    refreshAction(apis),
    { id: "delete", text: "Delete", disabled: !selected, onClick: () => setDeleting(true) },
    { id: "create", text: "Create API", primary: true, href: apigatewayRoutes.create },
  ];

  const header = (
    <Header
      variant='awsui-h1-sticky'
      info={<PinServiceButton />}
      counter={apis.data ? `(${apis.data.rows.length})` : undefined}
      description={<>REST, HTTP and WebSocket APIs.<br />Region: <RegionName region={region} />.</>}
      actions={<ActionBar compact={compact} actions={barActions} />}
    >
      APIs
    </Header>
  );

  return (
    <div ref={ref}>
      {apis.data?.failures.map(({ family, error }) => (
        <Alert key={family} type='error' header="Couldn't load some APIs">
          {family}: {errorMessage(error)}
        </Alert>
      ))}
      <Table
        {...collectionProps}
        variant='full-page'
        selectionType='single'
        ariaLabels={selectionLabels<ApiRow>("API", (item) => item.name)}
        trackBy={rowKey}
        items={items}
        loading={apis.isLoading}
        loadingText='Loading APIs'
        columnDefinitions={compact ? compactColumns : wideColumns}
        header={header}
        filter={
          <ListFilter {...filterProps} label='Find APIs by name' count={filteredItemsCount} />
        }
        pagination={<Pagination {...paginationProps} />}
      />
      {deleting && selected && (
        <DeleteApiModal api={selected} onDismiss={() => setDeleting(false)} onDone={finishDelete} />
      )}
    </div>
  );
}
