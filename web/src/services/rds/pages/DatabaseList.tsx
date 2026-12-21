import { RegionName } from "@shared/components/RegionName.tsx";
import { PinServiceButton } from "@shared/components/PinServiceButton.tsx";
import { useCollectionParams } from "@shared/hooks/useCollectionParams.ts";
import type { DBInstance } from "@aws-sdk/client-rds";
import Button from "@cloudscape-design/components/button";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import { ActionBar, refreshAction, type BarAction } from "@shared/components/ActionBar.tsx";
import { ListFilter } from "@shared/components/ListFilter.tsx";
import Table, { TwoLineCell, type TableProps } from "@shared/components/ResponsiveTable.tsx";
import { RDSClient } from "@aws-sdk/client-rds";
import { createRdsService } from "@localconsole/core/rds";
import { countIn } from "@shared/aws.ts";
import { EmptyState, emptyOrError, type OtherRegions } from "@shared/components/TableStates.tsx";
import { NOT_AVAILABLE } from "@localconsole/core/shared";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useHelpPanel } from "@shared/hooks/useHelpPanel.ts";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { useFollow } from "@shared/hooks/useFollow.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { selectionLabels } from "@shared/tableAriaLabels.ts";
import { useDatabaseActions } from "../components/DatabaseActions.tsx";
import { RdsHelp } from "../help.tsx";
import { DatabaseStatus } from "../components/DatabaseStatus.tsx";
import { engineText, rdsRoutes } from "@localconsole/core/rds";
import { useDatabases } from "../hooks/useDatabases.ts";
import { rdsBaseCrumbs } from "../routes.ts";

const ID_FIELD = "DBInstanceIdentifier";

const idOf = (database: DBInstance) => database.DBInstanceIdentifier ?? "";

const databasesElsewhere: OtherRegions = {
  noun: "database",
  count: countIn(RDSClient, async (rds) => (await createRdsService(rds).listDatabases()).length),
};

export function DatabaseList() {
  useBreadcrumbs(rdsBaseCrumbs);
  useHelpPanel(RdsHelp);
  const follow = useFollow();
  const { ref, compact } = useIsCompact();
  const { region } = useLoadedConfig();
  const databases = useDatabases();

  const createButton = (
    <Button variant='primary' href={rdsRoutes.createDatabase} onFollow={follow}>
      Create database
    </Button>
  );

  const { items, collectionProps, filterProps, paginationProps, filteredItemsCount, actions } =
    useCollectionParams<DBInstance>(databases.data ?? [], {
      filtering: {
        empty: emptyOrError(
          databases,
          <EmptyState
            title='No databases'
            otherRegions={databasesElsewhere}
            description='Create a database with CDK or your IaC, then refresh.'
            action={createButton}
          />,
        ),
        fields: [ID_FIELD],
      },
      sorting: { defaultState: { sortingColumn: { sortingField: ID_FIELD } } },
      selection: { trackBy: ID_FIELD },
    });

  // Use the latest copy of the selected row: selectedItems holds the old status and the menu would lock wrongly after Stop / Start
  const selectedId = collectionProps.selectedItems?.[0]?.DBInstanceIdentifier;
  const selected = databases.data?.find((database) => idOf(database) === selectedId);
  const databaseActions = useDatabaseActions(selected, () => actions.setSelectedItems([]));

  const idLink = (database: DBInstance) => (
    <Link href={rdsRoutes.database(idOf(database))} onFollow={follow}>
      {idOf(database)}
    </Link>
  );

  const idColumn: TableProps.ColumnDefinition<DBInstance> = {
    id: "id",
    header: "DB identifier",
    sortingField: ID_FIELD,
    isRowHeader: true,
    cell: idLink,
  };
  const statusColumn: TableProps.ColumnDefinition<DBInstance> = {
    id: "status",
    header: "Status",
    cell: (database) => <DatabaseStatus database={database} />,
  };

  const wideColumns: TableProps.ColumnDefinition<DBInstance>[] = [
    idColumn,
    { id: "engine", header: "Engine", cell: engineText },
    statusColumn,
    { id: "size", header: "Size", cell: (database) => database.DBInstanceClass ?? NOT_AVAILABLE },
  ];

  const compactColumns: TableProps.ColumnDefinition<DBInstance>[] = [
    {
      ...idColumn,
      cell: (database) => (
        <TwoLineCell
          primary={idLink(database)}
          secondary={[engineText(database), database.DBInstanceClass]}
        />
      ),
    },
    statusColumn,
  ];

  const barActions: BarAction[] = [
    refreshAction(databases),
    { id: "create", text: "Create database", primary: true, href: rdsRoutes.createDatabase },
  ];

  const header = (
    <Header
      variant='awsui-h1-sticky'
      info={<PinServiceButton />}
      counter={databases.data ? `(${databases.data.length})` : undefined}
      description={<>PostgreSQL and MySQL databases running in Floci.<br />Region: <RegionName region={region} />.</>}
      actions={
        <ActionBar
          compact={compact}
          actions={barActions}
          menuItems={databaseActions.menuItems}
          onMenuItemClick={databaseActions.onMenuItemClick}
        />
      }
    >
      Databases
    </Header>
  );

  return (
    <div ref={ref}>
      <Table
        {...collectionProps}
        variant='full-page'
        selectionType='single'
        ariaLabels={selectionLabels<DBInstance>("database", idOf)}
        trackBy={ID_FIELD}
        items={items}
        loading={databases.isLoading}
        loadingText='Loading databases'
        columnDefinitions={compact ? compactColumns : wideColumns}
        wrapLines={compact}
        header={header}
        filter={
          <ListFilter
            {...filterProps}
            label='Find databases by identifier'
            count={filteredItemsCount}
          />
        }
        pagination={<Pagination {...paginationProps} />}
      />
      {databaseActions.modal}
    </div>
  );
}
