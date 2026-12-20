import { RegionName } from "@shared/components/RegionName.tsx";
import { PinServiceButton } from "@shared/components/PinServiceButton.tsx";
import { useCollectionParams } from "@shared/hooks/useCollectionParams.ts";
import Button from "@cloudscape-design/components/button";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import { ActionBar, refreshAction, type BarAction } from "@shared/components/ActionBar.tsx";
import { ListFilter } from "@shared/components/ListFilter.tsx";
import Table, { TwoLineCell, type TableProps } from "@shared/components/ResponsiveTable.tsx";
import { KMSClient } from "@aws-sdk/client-kms";
import { countIn } from "@shared/aws.ts";
import { EmptyState, emptyOrError, type OtherRegions } from "@shared/components/TableStates.tsx";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useHelpPanel } from "@shared/hooks/useHelpPanel.ts";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { useFollow } from "@shared/hooks/useFollow.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { selectionLabels } from "@shared/tableAriaLabels.ts";
import { useKeyActions } from "../components/KeyActions.tsx";
import { KmsHelp } from "../help.tsx";
import { KeyStatus } from "../components/KeyStatus.tsx";
import {
  createKmsService,
  KEY_MANAGERS,
  type KeyManager,
  keyTypeLabel,
  keyUsageLabel,
  kmsRoutes,
} from "@localconsole/core/kms";
import { containsText } from "@localconsole/core/shared";
import { useKeys, type KeyRow } from "../hooks/useKeys.ts";
import { kmsBaseCrumbs } from "../routes.ts";

const keyIdOfRow = (row: KeyRow) => row.meta.KeyId ?? "";

const matchesText = (row: KeyRow, text: string) =>
  containsText([keyIdOfRow(row), ...row.aliases], text);

const PAGES: Record<KeyManager, { title: string; description: string; crumb: string }> = {
  CUSTOMER: {
    title: "Customer managed keys",
    description: "Keys you create in Floci.",
    crumb: "Customer managed keys",
  },
  AWS: {
    title: "AWS managed keys",
    description: "Default keys of AWS services in Floci. You can't change them.",
    crumb: "AWS managed keys",
  },
};

const keysElsewhere: OtherRegions = {
  noun: "key",
  count: countIn(
    KMSClient,
    async (kms) => (await createKmsService(kms).listKeys(KEY_MANAGERS.customer)).length,
  ),
};

function KeyList({ manager }: { manager: KeyManager }) {
  const customer = manager === KEY_MANAGERS.customer;
  const page = PAGES[manager];
  const href = customer ? kmsRoutes.keys : kmsRoutes.awsKeys;
  useBreadcrumbs([kmsBaseCrumbs[0], { text: page.crumb, href }]);
  useHelpPanel(KmsHelp);
  const follow = useFollow();
  const { ref, compact } = useIsCompact();
  const { region } = useLoadedConfig();
  const keys = useKeys(manager);

  const createButton = (
    <Button variant='primary' href={kmsRoutes.createKey} onFollow={follow}>
      Create key
    </Button>
  );

  const { items, collectionProps, filterProps, paginationProps, filteredItemsCount } =
    useCollectionParams<KeyRow>(keys.data ?? [], {
      filtering: {
        empty: emptyOrError(
          keys,
          <EmptyState
            title='No keys'
            otherRegions={customer ? keysElsewhere : undefined}
            description={
              customer ? "Create a key, or create one with CDK, then refresh." : undefined
            }
            action={customer ? createButton : undefined}
          />,
        ),
        filteringFunction: matchesText,
      },
      selection: { trackBy: (row) => keyIdOfRow(row) },
    });

  // Use the latest copy of the selected row: selectedItems holds stale state and the menu would lock wrongly
  const selectedId =
    collectionProps.selectedItems?.[0] && keyIdOfRow(collectionProps.selectedItems[0]);
  const selected = keys.data?.find((row) => keyIdOfRow(row) === selectedId);
  const keyActions = useKeyActions(selected);

  const nameCell = (row: KeyRow) => (
    <Link href={kmsRoutes.key(keyIdOfRow(row))} onFollow={follow}>
      {row.aliases[0] ?? keyIdOfRow(row)}
    </Link>
  );
  const statusColumn: TableProps.ColumnDefinition<KeyRow> = {
    id: "status",
    header: "Status",
    cell: (row) => <KeyStatus meta={row.meta} />,
  };

  const wideColumns: TableProps.ColumnDefinition<KeyRow>[] = [
    { id: "alias", header: "Aliases", isRowHeader: true, cell: nameCell },
    { id: "id", header: "Key ID", cell: keyIdOfRow },
    statusColumn,
    { id: "type", header: "Key type", cell: (row) => keyTypeLabel(row.meta) },
    { id: "usage", header: "Key usage", cell: (row) => keyUsageLabel(row.meta.KeyUsage) },
  ];

  const compactColumns: TableProps.ColumnDefinition<KeyRow>[] = [
    {
      id: "alias",
      header: "Key",
      isRowHeader: true,
      cell: (row) => (
        <TwoLineCell
          primary={nameCell(row)}
          secondary={[keyIdOfRow(row), keyTypeLabel(row.meta), keyUsageLabel(row.meta.KeyUsage)]}
        />
      ),
    },
    statusColumn,
  ];

  const barActions: BarAction[] = [
    refreshAction(keys),
    ...(customer
      ? [{ id: "create", text: "Create key", primary: true, href: kmsRoutes.createKey }]
      : []),
  ];

  const header = (
    <Header
      variant='awsui-h1-sticky'
      info={<PinServiceButton />}
      counter={keys.data ? `(${keys.data.length})` : undefined}
      description={<>{page.description}<br />Region: <RegionName region={region} />.</>}
      actions={
        <ActionBar
          compact={compact}
          actions={barActions}
          menuItems={customer ? keyActions.menuItems : undefined}
          onMenuItemClick={customer ? keyActions.onMenuItemClick : undefined}
        />
      }
    >
      {page.title}
    </Header>
  );

  return (
    <div ref={ref}>
      <Table
        {...collectionProps}
        variant='full-page'
        selectionType={customer ? "single" : undefined}
        ariaLabels={selectionLabels<KeyRow>("key", keyIdOfRow)}
        trackBy={keyIdOfRow}
        items={items}
        loading={keys.isLoading}
        loadingText='Loading keys'
        columnDefinitions={compact ? compactColumns : wideColumns}
        wrapLines={compact}
        header={header}
        filter={
          <ListFilter
            {...filterProps}
            label='Find keys by alias or ID'
            count={filteredItemsCount}
          />
        }
        pagination={<Pagination {...paginationProps} />}
      />
      {keyActions.modal}
    </div>
  );
}

export const CustomerKeyList = () => <KeyList manager={KEY_MANAGERS.customer} />;
export const AwsKeyList = () => <KeyList manager={KEY_MANAGERS.aws} />;
