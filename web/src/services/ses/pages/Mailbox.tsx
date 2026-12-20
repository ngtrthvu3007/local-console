import { RegionName } from "@shared/components/RegionName.tsx";
import { PinServiceButton } from "@shared/components/PinServiceButton.tsx";
import { Fragment, useState } from "react";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import CollectionPreferences from "@cloudscape-design/components/collection-preferences";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import Toggle from "@cloudscape-design/components/toggle";
import { ListFilter } from "@shared/components/ListFilter.tsx";
import Table, { TwoLineCell, type TableProps } from "@shared/components/ResponsiveTable.tsx";
import { ActionBar, refreshAction, type BarAction } from "@shared/components/ActionBar.tsx";
import { ResponsiveActions } from "@shared/components/ResponsiveActions.tsx";
import { SESv2Client } from "@aws-sdk/client-sesv2";
import { proxyEndpoint, countIn } from "@shared/aws.ts";
import { EmptyState, emptyOrError, type OtherRegions } from "@shared/components/TableStates.tsx";
import { DETAIL_SEPARATOR, NOT_AVAILABLE, formatDate } from "@localconsole/core/shared";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useHelpPanel } from "@shared/hooks/useHelpPanel.ts";
import { useCollectionParams } from "@shared/hooks/useCollectionParams.ts";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { useOpenParam } from "@shared/hooks/useOpenParam.ts";
import { useFullWidth } from "@shared/hooks/useFullWidth.ts";
import { useSplitPanel } from "@shared/hooks/useSplitPanel.ts";
import { useTablePreferences } from "@shared/hooks/useTablePreferences.ts";
import { selectionLabels } from "@shared/tableAriaLabels.ts";
import { DeleteEmailsModal } from "../components/DeleteEmailsModal.tsx";
import { EmailPanel } from "../components/EmailPanel.tsx";
import {
  ADDRESS_SEPARATOR,
  createSesService,
  NO_SUBJECT,
  matchesSearch,
  recipientsOf,
  sentAt,
  type Email,
  SEARCH_PARAMS,
  sesRoutes,
} from "@localconsole/core/ses";
import { useEmailContent, useMailbox, useMimeFields } from "../hooks/useMailbox.ts";
import { sesBaseCrumbs } from "../routes.ts";
import { SesHelp } from "../help.tsx";

const ID_FIELD = "Id";
const ATTACHMENT_ICON = "📎";
const PREFERENCES_KEY = "ses-mailbox";
type DeleteTarget = { emails: readonly Email[]; all: boolean };

const crumbs = [...sesBaseCrumbs, { text: "Mailbox", href: sesRoutes.mailbox }];

function Recipients({ email }: { email: Email }) {
  const [first, ...others] = recipientsOf(email);
  if (!first) return <>{NOT_AVAILABLE}</>;

  return (
    <>
      {first}
      {others.length > 0 && (
        <Box color='text-body-secondary' display='inline'>
          {" "}
          +{others.length}
        </Box>
      )}
    </>
  );
}

function SubjectCell({ email }: { email: Email }) {
  if (email.RejectReason) {
    return <StatusIndicator type='error'>Rejected: {email.RejectReason}</StatusIndicator>;
  }

  return (
    <>
      {email.Attachments?.length ? `${ATTACHMENT_ICON} ` : ""}
      {email.Subject || NO_SUBJECT}
    </>
  );
}

const emailsElsewhere: OtherRegions = {
  noun: "email",
  count: countIn(
    SESv2Client,
    async (ses, region) =>
      (await createSesService(ses, { flociUrl: proxyEndpoint(), region }).listEmails()).length,
  ),
};

export function Mailbox() {
  useBreadcrumbs(crumbs);
  useHelpPanel(SesHelp);
  useFullWidth();
  const { region } = useLoadedConfig();
  const { ref, compact } = useIsCompact();
  const preferences = useTablePreferences(PREFERENCES_KEY);
  const opened = useOpenParam(SEARCH_PARAMS.email);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const mailbox = useMailbox(autoRefresh);
  const emails = useMimeFields(mailbox.data);
  // Keep a copy of the emails to delete, not a flag: if Auto refresh runs or the mail closes while the modal is open, it still lists what the user saw
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const openEmail = emails?.find((email) => email.Id === opened.openId);
  const openContent = useEmailContent(openEmail);

  const emptyState = emptyOrError(
    mailbox,
    <EmptyState
      title='No emails yet'
      otherRegions={emailsElsewhere}
      description='Emails your app sends through SES show up here.'
    />,
  );

  const { items, collectionProps, filterProps, paginationProps, filteredItemsCount, actions } =
    useCollectionParams<Email>(
      emails ?? [],
      {
        filtering: {
          empty: emptyState,
          filteringFunction: matchesSearch,
        },
        pagination: { pageSize: preferences.pageSize },
        selection: { trackBy: ID_FIELD },
      },
      SEARCH_PARAMS.search,
    );

  const selected = collectionProps.selectedItems ?? [];

  const finishDelete = (deleted: readonly Email[]) => {
    setDeleteTarget(null);
    actions.setSelectedItems([]);
    if (deleted.some((email) => email.Id === opened.openId)) opened.close();
  };

  const panelHeader = (email: Email) =>
    email.RejectReason ? "Rejected email" : openContent.data?.subject || NO_SUBJECT;

  /** SplitPanel's description renders inside <p>, so inline elements only (no KeyValuePairs, which uses div). */
  const panelDescription = (email: Email) => {
    const address = (value: string) => <span className='console-nowrap'>{value}</span>;
    const to = openContent.data?.to;
    return (
      <>
        <b>From</b> {address(email.Source ?? NOT_AVAILABLE)}
        {DETAIL_SEPARATOR}
        <b>Sent</b> {formatDate(sentAt(email))}
        {DETAIL_SEPARATOR}
        <b>To</b>{" "}
        {to?.length
          ? to.map((addr, i) => (
              <Fragment key={addr}>
                {i > 0 && ADDRESS_SEPARATOR}
                {address(addr)}
              </Fragment>
            ))
          : NOT_AVAILABLE}
      </>
    );
  };

  useSplitPanel(
    openEmail
      ? {
          header: panelHeader(openEmail),
          description: panelDescription(openEmail),
          onClose: opened.close,
          body: (
            <SpaceBetween size='m'>
              <ResponsiveActions>
                <Button onClick={() => setDeleteTarget({ emails: [openEmail], all: false })}>
                  Delete
                </Button>
              </ResponsiveActions>
              <EmailPanel key={openEmail.Id} email={openEmail} />
            </SpaceBetween>
          ),
        }
      : null,
  );

  const subjectLink = (email: Email) => (
    <Link
      href={opened.href(email.Id)}
      onFollow={(event) => {
        event.preventDefault();
        opened.open(email.Id);
      }}
    >
      {/* Cloudscape Table has no "open row" style */}
      {email.Id === opened.openId ? (
        <strong>
          <SubjectCell email={email} />
        </strong>
      ) : (
        <SubjectCell email={email} />
      )}
    </Link>
  );

  const toColumn: TableProps.ColumnDefinition<Email> = {
    id: "to",
    header: "To",
    cell: (email) => <Recipients email={email} />,
  };

  const subjectColumn: TableProps.ColumnDefinition<Email> = {
    id: "subject",
    header: "Subject",
    isRowHeader: true,
    cell: subjectLink,
  };

  const fromColumn: TableProps.ColumnDefinition<Email> = {
    id: "from",
    header: "From",
    cell: (email) => email.Source ?? NOT_AVAILABLE,
  };

  const sentColumn: TableProps.ColumnDefinition<Email> = {
    id: "sent",
    header: "Sent",
    cell: (email) => formatDate(sentAt(email)),
  };

  const compactColumns: TableProps.ColumnDefinition<Email>[] = [
    {
      ...subjectColumn,
      cell: (email) => (
        <TwoLineCell
          primary={subjectLink(email)}
          secondary={
            <>
              <Recipients email={email} />
              {DETAIL_SEPARATOR}
              {formatDate(sentAt(email))}
            </>
          }
        />
      ),
    },
  ];

  const barActions: BarAction[] = [
    refreshAction(mailbox),
    {
      id: "delete",
      text: "Delete",
      disabled: !selected.length,
      onClick: () => setDeleteTarget({ emails: selected, all: false }),
    },
    {
      id: "deleteAll",
      text: "Delete all",
      disabled: !emails?.length,
      onClick: () => setDeleteTarget({ emails: emails ?? [], all: true }),
    },
  ];

  const header = (
    <Header
      variant='awsui-h1-sticky'
      info={<PinServiceButton />}
      counter={emails ? `(${emails.length})` : undefined}
      description={<>Emails your app sent through SES in <RegionName region={region} />. Nothing is delivered.</>}
      actions={
        <SpaceBetween direction='horizontal' size='l' alignItems='center'>
          <Toggle checked={autoRefresh} onChange={({ detail }) => setAutoRefresh(detail.checked)}>
            Auto refresh
          </Toggle>
          <ActionBar compact={compact} actions={barActions} />
        </SpaceBetween>
      }
    >
      Mailbox
    </Header>
  );

  return (
    <div ref={ref}>
      <Table
        {...collectionProps}
        variant='full-page'
        selectionType='multi'
        ariaLabels={selectionLabels<Email>("email", (item) => item.Subject || item.Id)}
        trackBy={ID_FIELD}
        items={items}
        loading={mailbox.isLoading}
        loadingText='Loading emails'
        columnDefinitions={
          compact ? compactColumns : [toColumn, subjectColumn, fromColumn, sentColumn]
        }
        wrapLines={compact}
        header={header}
        filter={
          <ListFilter
            {...filterProps}
            label='Find by recipient, sender or subject'
            count={filteredItemsCount}
          />
        }
        pagination={<Pagination {...paginationProps} />}
        preferences={<CollectionPreferences {...preferences.preferencesProps()} />}
      />
      {deleteTarget && (
        <DeleteEmailsModal
          emails={deleteTarget.emails}
          all={deleteTarget.all}
          onDismiss={() => setDeleteTarget(null)}
          onDeleted={() => finishDelete(deleteTarget.emails)}
        />
      )}
    </div>
  );
}
