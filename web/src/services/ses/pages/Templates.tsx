import { useState } from "react";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import type { EmailTemplateMetadata } from "@aws-sdk/client-sesv2";
import { ActionBar, type BarAction, refreshAction } from "@shared/components";
import {
  emptyOrError,
  EmptyState,
  ListFilter,
  ListHeader,
  selectionLabels,
  Table,
  type TableProps,
} from "@shared/components/table";
import {
  useBreadcrumbs,
  useCollectionParams,
  useHelpPanel,
  useIsCompact,
  useOpenParam,
  useSplitPanel,
} from "@shared/hooks";
import { NOT_AVAILABLE, formatDate } from "@localconsole/core/shared";
import { DeleteTemplatesModal } from "../components/DeleteTemplatesModal.tsx";
import { SendEmailModal } from "../components/SendEmailModal.tsx";
import { TemplatePanel } from "../components/TemplatePanel.tsx";
import { TestTemplateModal } from "../components/TestTemplateModal.tsx";
import { useVerifiedSenders } from "../hooks/useIdentities.ts";
import { useTemplate, useTemplates } from "../hooks/useTemplates.ts";
import { SEARCH_PARAMS, sesRoutes } from "@localconsole/core/ses";
import { sesBaseCrumbs } from "../routes.ts";
import { SesHelp } from "../help.tsx";

const NAME_FIELD = "TemplateName";
const crumbs = [...sesBaseCrumbs, { text: "Templates", href: sesRoutes.templates }];

export function Templates() {
  useBreadcrumbs(crumbs);
  useHelpPanel(SesHelp);
  const { ref, compact } = useIsCompact();
  const templates = useTemplates();
  // Keep the templates themselves, not a flag, so the modal doesn't get stuck when the panel closes
  const [deleting, setDeleting] = useState<readonly EmailTemplateMetadata[] | null>(null);
  const [testing, setTesting] = useState<string>();
  const [sending, setSending] = useState<{ name: string; data: string }>();
  const [firstSender = ""] = useVerifiedSenders();
  const opened = useOpenParam(SEARCH_PARAMS.template);
  const openName = templates.data?.find(
    (template) => template.TemplateName === opened.openId,
  )?.TemplateName;
  const openContent = useTemplate(openName);

  const emptyState = emptyOrError(
    templates,
    <EmptyState
      title='No templates yet'
      description='Templates your app or CDK creates show up here.'
    />,
  );

  const { items, collectionProps, filterProps, filteredItemsCount, paginationProps, actions } =
    useCollectionParams<EmailTemplateMetadata>(templates.data ?? [], {
      filtering: { empty: emptyState, fields: [NAME_FIELD] },
      sorting: { defaultState: { sortingColumn: { sortingField: NAME_FIELD } } },
      selection: { trackBy: NAME_FIELD },
    });

  const selected = collectionProps.selectedItems ?? [];
  const finishDelete = (names: string[]) => {
    setDeleting(null);
    actions.setSelectedItems([]);
    if (openName && names.includes(openName)) opened.close();
  };

  // SplitPanel's description renders inside <p>, so text only
  useSplitPanel(
    openName
      ? {
          header: openName,
          description: openContent.data?.Subject ?? NOT_AVAILABLE,
          onClose: opened.close,
          body: <TemplatePanel key={openName} name={openName} />,
        }
      : null,
  );

  const nameColumn: TableProps.ColumnDefinition<EmailTemplateMetadata> = {
    id: "name",
    header: "Name",
    sortingField: NAME_FIELD,
    isRowHeader: true,
    cell: ({ TemplateName: name }) =>
      name ? (
        <Link
          href={opened.href(name)}
          onFollow={(event) => {
            event.preventDefault();
            opened.open(name);
          }}
        >
          {/* Cloudscape Table has no "open row" style */}
          {name === openName ? <strong>{name}</strong> : name}
        </Link>
      ) : (
        NOT_AVAILABLE
      ),
  };
  const createdColumn: TableProps.ColumnDefinition<EmailTemplateMetadata> = {
    id: "created",
    header: "Created",
    cell: (template) => formatDate(template.CreatedTimestamp),
  };

  const barActions: BarAction[] = [
    refreshAction(templates),
    {
      id: "test",
      text: "Test template",
      disabled: selected.length !== 1,
      onClick: () => setTesting(selected[0]?.TemplateName),
    },
    {
      id: "delete",
      text: "Delete",
      disabled: !selected.length,
      onClick: () => setDeleting(selected),
    },
  ];

  const header = (
    <ListHeader
      title='Templates'
      count={templates.data?.length}
      description='Templates your app sends emails with.'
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
        ariaLabels={selectionLabels<EmailTemplateMetadata>(
          "template",
          (item) => item.TemplateName ?? "",
        )}
        trackBy={NAME_FIELD}
        items={items}
        loading={templates.isLoading}
        loadingText='Loading templates'
        columnDefinitions={[nameColumn, createdColumn]}
        wrapLines={compact}
        header={header}
        filter={<ListFilter {...filterProps} label='Find templates' count={filteredItemsCount} />}
        pagination={<Pagination {...paginationProps} />}
      />
      {testing && (
        <TestTemplateModal
          name={testing}
          onDismiss={() => setTesting(undefined)}
          onSend={(data) => {
            setTesting(undefined);
            setSending({ name: testing, data });
          }}
        />
      )}
      {sending && (
        <SendEmailModal
          from={firstSender}
          template={sending}
          onDismiss={() => setSending(undefined)}
        />
      )}
      {deleting && (
        <DeleteTemplatesModal
          templates={deleting}
          onDismiss={() => setDeleting(null)}
          onDone={finishDelete}
        />
      )}
    </div>
  );
}
