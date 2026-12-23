import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import ContentLayout from "@cloudscape-design/components/content-layout";
import Header from "@cloudscape-design/components/header";
import Tabs, { type TabsProps } from "@cloudscape-design/components/tabs";
import type { TableDescription } from "@aws-sdk/client-dynamodb";
import { useTabParam } from "@shared/hooks/useTabParam.ts";
import { ActionBar, copyAction, type BarAction } from "@shared/components/ActionBar.tsx";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { pageState } from "@shared/components/PageState.tsx";
import { pluralize, DETAIL_SEPARATOR } from "@localconsole/core/shared";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useHelpPanel } from "@shared/hooks/useHelpPanel.ts";
import { DeleteTablesModal } from "../components/DeleteTablesModal.tsx";
import { DynamoDbHelp } from "../help.tsx";
import { ItemsTab } from "../components/ItemsTab.tsx";
import { SettingsTab } from "../components/SettingsTab.tsx";
import { keyText } from "../components/KeyLabel.tsx";
import { StackLink } from "@shared/StackLink.tsx";
import { useTable } from "../hooks/useTables.ts";
import { keySchemaOf, TABLE_TABS, dynamodbRoutes } from "@localconsole/core/dynamodb";
import { tableCrumbs } from "../routes.ts";

function tableSummary(table: TableDescription) {
  const keys = keySchemaOf(table);
  return [
    keyText(keys.partitionKey),
    keys.sortKey && keyText(keys.sortKey),
    pluralize(table.ItemCount ?? 0, "item"),
    table.StreamSpecification?.StreamEnabled ? "Stream on" : "Stream off",
  ]
    .filter(Boolean)
    .join(DETAIL_SEPARATOR);
}

export function TableDetail() {
  const { table: tableName = "" } = useParams();
  const navigate = useNavigate();
  const [tab, setTab] = useTabParam(TABLE_TABS, TABLE_TABS.items);
  const details = useTable(tableName);
  const [deleting, setDeleting] = useState(false);

  useBreadcrumbs(tableCrumbs(tableName));
  useHelpPanel(DynamoDbHelp);
  const { ref, compact } = useIsCompact();

  const state = pageState(details, {
    ready: Boolean(details.data),
    title: `Table ${tableName} not found`,
    backHref: dynamodbRoutes.tables,
    backText: "View tables",
  });
  if (state || !details.data) return state;

  const table = details.data;
  const tabs: TabsProps.Tab[] = [
    {
      id: TABLE_TABS.items,
      label: "Items",
      content: <ItemsTab key={tableName} table={table} />,
    },
    { id: TABLE_TABS.settings, label: "Settings", content: <SettingsTab table={table} /> },
  ];

  const barActions: BarAction[] = [
    copyAction("Copy ARN", table.TableArn, "ARN"),
    { id: "delete", text: "Delete", onClick: () => setDeleting(true) },
  ];

  const header = (
    <Header
      variant='h1'
      description={
        <>
          {tableSummary(table)}
          <StackLink separated type='AWS::DynamoDB::Table' physicalId={tableName} />
        </>
      }
      actions={<ActionBar compact={compact} actions={barActions} />}
    >
      {tableName}
    </Header>
  );

  return (
    <div ref={ref}>
      <ContentLayout header={header}>
        <Tabs activeTabId={tab} tabs={tabs} onChange={({ detail }) => setTab(detail.activeTabId)} />
        {deleting && (
          <DeleteTablesModal
            tables={[table]}
            onDismiss={() => setDeleting(false)}
            onDone={() => navigate(dynamodbRoutes.tables)}
          />
        )}
      </ContentLayout>
    </div>
  );
}
