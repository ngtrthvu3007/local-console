import { RegionName } from "@shared/components/RegionName.tsx";
import { PinServiceButton } from "@shared/components/PinServiceButton.tsx";
import { useState } from "react";
import { useCollectionParams } from "@shared/hooks/useCollectionParams.ts";
import type { SecretListEntry } from "@aws-sdk/client-secrets-manager";
import Button from "@cloudscape-design/components/button";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import { ActionBar, refreshAction, type BarAction } from "@shared/components/ActionBar.tsx";
import { ListFilter } from "@shared/components/ListFilter.tsx";
import Table, { TwoLineCell, type TableProps } from "@shared/components/ResponsiveTable.tsx";
import { SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import { createSecretsService } from "@localconsole/core/secretsmanager";
import { countIn } from "@shared/aws.ts";
import { EmptyState, emptyOrError, type OtherRegions } from "@shared/components/TableStates.tsx";
import { NOT_AVAILABLE, formatDate } from "@localconsole/core/shared";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useHelpPanel } from "@shared/hooks/useHelpPanel.ts";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { useFollow } from "@shared/hooks/useFollow.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { selectionLabels } from "@shared/tableAriaLabels.ts";
import { DeleteSecretModal } from "../components/DeleteSecretModal.tsx";
import { SecretsManagerHelp } from "../help.tsx";
import { useSecrets } from "../hooks/useSecrets.ts";
import { secretsRoutes } from "@localconsole/core/secretsmanager";
import { secretsBaseCrumbs } from "../routes.ts";

const NAME_FIELD = "Name";

const nameOf = (secret: SecretListEntry) => secret.Name ?? "";

const secretsElsewhere: OtherRegions = {
  noun: "secret",
  count: countIn(
    SecretsManagerClient,
    async (secrets) => (await createSecretsService(secrets).listSecrets()).length,
  ),
};

export function SecretList() {
  useBreadcrumbs(secretsBaseCrumbs);
  useHelpPanel(SecretsManagerHelp);
  const follow = useFollow();
  const { ref, compact } = useIsCompact();
  const { region } = useLoadedConfig();
  const secrets = useSecrets();
  const [deleting, setDeleting] = useState(false);

  const createButton = (
    <Button variant='primary' href={secretsRoutes.createSecret} onFollow={follow}>
      Store a new secret
    </Button>
  );

  const { items, collectionProps, filterProps, paginationProps, filteredItemsCount, actions } =
    useCollectionParams<SecretListEntry>(secrets.data ?? [], {
      filtering: {
        empty: emptyOrError(
          secrets,
          <EmptyState
            title='No secrets'
            otherRegions={secretsElsewhere}
            description={<>You don't have any secrets in <RegionName region={region} />.</>}
            action={createButton}
          />,
        ),
        fields: [NAME_FIELD],
      },
      sorting: { defaultState: { sortingColumn: { sortingField: NAME_FIELD } } },
      selection: { trackBy: NAME_FIELD },
    });

  const selected = collectionProps.selectedItems?.[0];

  const nameLink = (secret: SecretListEntry) => (
    <Link href={secretsRoutes.secret(nameOf(secret))} onFollow={follow}>
      {nameOf(secret)}
    </Link>
  );

  const rotation = (secret: SecretListEntry) =>
    secret.RotationEnabled ? <StatusIndicator>Enabled</StatusIndicator> : NOT_AVAILABLE;

  const nameColumn: TableProps.ColumnDefinition<SecretListEntry> = {
    id: "name",
    header: "Secret name",
    sortingField: NAME_FIELD,
    isRowHeader: true,
    cell: nameLink,
  };

  const wideColumns: TableProps.ColumnDefinition<SecretListEntry>[] = [
    nameColumn,
    { id: "description", header: "Description", cell: (s) => s.Description || NOT_AVAILABLE },
    { id: "changed", header: "Last changed", cell: (s) => formatDate(s.LastChangedDate) },
    { id: "rotation", header: "Rotation", cell: rotation },
  ];

  const compactColumns: TableProps.ColumnDefinition<SecretListEntry>[] = [
    {
      ...nameColumn,
      cell: (secret) => (
        <TwoLineCell
          primary={nameLink(secret)}
          secondary={[secret.Description, formatDate(secret.LastChangedDate)]}
        />
      ),
    },
    { id: "rotation", header: "Rotation", cell: rotation },
  ];

  const barActions: BarAction[] = [
    refreshAction(secrets),
    { id: "delete", text: "Delete", disabled: !selected, onClick: () => setDeleting(true) },
    { id: "create", text: "Store a new secret", primary: true, href: secretsRoutes.createSecret },
  ];

  const header = (
    <Header
      variant='awsui-h1-sticky'
      info={<PinServiceButton />}
      counter={secrets.data ? `(${secrets.data.length})` : undefined}
      description={<>Credentials and settings your apps read at run time.<br />Region: <RegionName region={region} />.</>}
      actions={<ActionBar compact={compact} actions={barActions} />}
    >
      Secrets
    </Header>
  );

  return (
    <div ref={ref}>
      <Table
        {...collectionProps}
        variant='full-page'
        selectionType='single'
        ariaLabels={selectionLabels<SecretListEntry>("secret", nameOf)}
        trackBy={NAME_FIELD}
        items={items}
        loading={secrets.isLoading}
        loadingText='Loading secrets'
        columnDefinitions={compact ? compactColumns : wideColumns}
        wrapLines={compact}
        header={header}
        filter={
          <ListFilter {...filterProps} label='Find secrets by name' count={filteredItemsCount} />
        }
        pagination={<Pagination {...paginationProps} />}
      />
      {deleting && selected && (
        <DeleteSecretModal
          name={nameOf(selected)}
          onDismiss={() => setDeleting(false)}
          onDone={() => {
            setDeleting(false);
            actions.setSelectedItems([]);
          }}
        />
      )}
    </div>
  );
}
