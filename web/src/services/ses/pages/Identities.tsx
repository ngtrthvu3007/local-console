import { useState } from "react";
import Alert from "@cloudscape-design/components/alert";
import Button from "@cloudscape-design/components/button";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { VerificationStatus, type IdentityInfo } from "@aws-sdk/client-sesv2";
import { ActionBar, type BarAction, refreshAction, StatusBadge } from "@shared/components";
import { CodeSamples } from "@shared/components/code";
import {
  emptyOrError,
  EmptyState,
  ListFilter,
  ListHeader,
  selectionLabels,
  Table,
  type TableProps,
  TwoLineCell,
} from "@shared/components/table";
import {
  useBreadcrumbs,
  useCollectionParams,
  useFollow,
  useHelpPanel,
  useIsCompact,
  useSplitPanel,
} from "@shared/hooks";
import { NOT_AVAILABLE } from "@localconsole/core/shared";
import { AddEmailModal } from "../components/AddEmailModal.tsx";
import { DeleteIdentitiesModal } from "../components/DeleteIdentitiesModal.tsx";
import { identitySample, senderOf } from "../codeSamples.ts";
import { IDENTITY_TYPE_LABELS, sesRoutes } from "@localconsole/core/ses";
import { VERIFICATION_STATUS } from "../constants.ts";
import { SendEmailModal } from "../components/SendEmailModal.tsx";
import { SetConfigurationSetModal } from "../components/SetConfigurationSetModal.tsx";
import { useIdentities, useIdentityConfigurationSets } from "../hooks/useIdentities.ts";
import { sesBaseCrumbs } from "../routes.ts";
import { SesHelp } from "../help.tsx";

const NAME_FIELD = "IdentityName";

const UNVERIFIED_WARNING =
  "This identity isn't verified, so SES rejects mail from it. " +
  "Send from an email identity instead: Floci verifies those right away.";

const UNVERIFIED_REASON = "Floci rejects mail from an identity that isn't verified.";

const crumbs = [...sesBaseCrumbs, { text: "Identities", href: sesRoutes.identities }];

const isVerified = (identity?: IdentityInfo) =>
  identity?.VerificationStatus === VerificationStatus.SUCCESS;

const typeLabel = (identity: IdentityInfo) =>
  identity.IdentityType ? IDENTITY_TYPE_LABELS[identity.IdentityType] : NOT_AVAILABLE;

const statusBadge = (identity: IdentityInfo) => (
  <StatusBadge status={identity.VerificationStatus} styles={VERIFICATION_STATUS} />
);

export function Identities() {
  useBreadcrumbs(crumbs);
  useHelpPanel(SesHelp);
  const { ref, compact } = useIsCompact();
  const identities = useIdentities();
  const defaults = useIdentityConfigurationSets();
  const configurationSetLink = useFollow();
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [settingSet, setSettingSet] = useState(false);
  const [sending, setSending] = useState(false);

  const emptyState = emptyOrError(
    identities,
    <EmptyState
      title='No identities'
      description='Add the address your app sends from.'
      action={<Button onClick={() => setAdding(true)}>Add email</Button>}
    />,
  );

  const { items, collectionProps, filterProps, filteredItemsCount, paginationProps, actions } =
    useCollectionParams<IdentityInfo>(identities.data ?? [], {
      filtering: { empty: emptyState, fields: [NAME_FIELD] },
      sorting: { defaultState: { sortingColumn: { sortingField: NAME_FIELD } } },
      selection: { trackBy: NAME_FIELD },
    });

  // selectedItems keeps the status a row had when it was selected; read the fresh rows
  const selectedNames = collectionProps.selectedItems?.map((item) => item.IdentityName) ?? [];
  const selected = (identities.data ?? []).filter((item) =>
    selectedNames.includes(item.IdentityName),
  );
  const [openName, setOpenName] = useState<string>();

  const nameButton = (identity: IdentityInfo) => (
    <Button variant='inline-link' onClick={() => setOpenName(identity.IdentityName)}>
      {identity.IdentityName ?? NOT_AVAILABLE}
    </Button>
  );

  const finishDelete = () => {
    setDeleting(false);
    actions.setSelectedItems([]);
  };

  // Panel opens on name click, not selection: the panel narrows the page and folds Delete into a menu.
  // Domains on Floci stay pending verification (AWS needs DNS), so SES refuses to send from them
  const chosen = identities.data?.find((identity) => identity.IdentityName === openName);
  const sender = chosen?.IdentityName;

  useSplitPanel(
    sender
      ? {
          header: sender,
          description: `Send from ${senderOf(sender)}`,
          onClose: () => setOpenName(undefined),
          body: (
            <SpaceBetween size='m'>
              {!isVerified(chosen) && <Alert type='warning'>{UNVERIFIED_WARNING}</Alert>}
              <CodeSamples sample={identitySample(sender)} />
            </SpaceBetween>
          ),
        }
      : null,
  );

  const nameColumn: TableProps.ColumnDefinition<IdentityInfo> = {
    id: "identity",
    header: "Identity",
    sortingField: NAME_FIELD,
    isRowHeader: true,
    cell: nameButton,
  };

  const typeColumn: TableProps.ColumnDefinition<IdentityInfo> = {
    id: "type",
    header: "Type",
    cell: typeLabel,
  };

  const statusColumn: TableProps.ColumnDefinition<IdentityInfo> = {
    id: "status",
    header: "Status",
    cell: statusBadge,
  };

  const configurationSetText = (identity: IdentityInfo) =>
    `Set: ${defaults.get(identity.IdentityName ?? "") || NOT_AVAILABLE}`;

  const setColumn: TableProps.ColumnDefinition<IdentityInfo> = {
    id: "configurationSet",
    header: "Configuration set",
    cell: (identity) => {
      const set = defaults.get(identity.IdentityName ?? "");

      return set ? (
        <Link href={sesRoutes.configurationSetPage(set)} onFollow={configurationSetLink}>
          {set}
        </Link>
      ) : (
        NOT_AVAILABLE
      );
    },
  };

  const compactColumns: TableProps.ColumnDefinition<IdentityInfo>[] = [
    {
      ...nameColumn,
      cell: (identity) => (
        <TwoLineCell
          primary={
            <>
              {nameButton(identity)} {statusBadge(identity)}
            </>
          }
          secondary={[typeLabel(identity), configurationSetText(identity)]}
        />
      ),
    },
  ];

  const unverified = selected.length === 1 && !isVerified(selected[0]);

  const barActions: BarAction[] = [
    refreshAction(identities),
    {
      id: "send-test-email",
      text: "Send test email",
      disabled: selected.length !== 1 || unverified,
      disabledReason: unverified ? UNVERIFIED_REASON : undefined,
      onClick: () => setSending(true),
    },
    {
      id: "set-configuration-set",
      text: "Set configuration set",
      disabled: selected.length !== 1,
      onClick: () => setSettingSet(true),
    },
    { id: "delete", text: "Delete", disabled: !selected.length, onClick: () => setDeleting(true) },
    { id: "add", text: "Add email", primary: true, onClick: () => setAdding(true) },
  ];

  const header = (
    <ListHeader
      title='Identities'
      count={identities.data?.length}
      description='Addresses your app can send from. Floci verifies an email as soon as you add it.'
      showRegion
      actions={<ActionBar compact={compact} actions={barActions} />}
    />
  );

  return (
    <div ref={ref}>
      <Table
        {...collectionProps}
        variant='full-page'
        selectionType='multi'
        ariaLabels={selectionLabels<IdentityInfo>("identity", (item) => item.IdentityName ?? "")}
        trackBy={NAME_FIELD}
        items={items}
        loading={identities.isLoading}
        loadingText='Loading identities'
        columnDefinitions={
          compact ? compactColumns : [nameColumn, typeColumn, statusColumn, setColumn]
        }
        wrapLines={compact}
        header={header}
        filter={<ListFilter {...filterProps} label='Find identities' count={filteredItemsCount} />}
        pagination={<Pagination {...paginationProps} />}
      />
      {adding && <AddEmailModal onDismiss={() => setAdding(false)} />}
      {sending && selected[0]?.IdentityName && (
        <SendEmailModal
          from={senderOf(selected[0].IdentityName)}
          onDismiss={() => setSending(false)}
        />
      )}
      {settingSet && selected[0]?.IdentityName && (
        <SetConfigurationSetModal
          identity={selected[0].IdentityName}
          current={defaults.get(selected[0].IdentityName)}
          onDismiss={() => setSettingSet(false)}
        />
      )}
      {deleting && (
        <DeleteIdentitiesModal
          identities={selected}
          onDismiss={() => setDeleting(false)}
          onDone={finishDelete}
        />
      )}
    </div>
  );
}
