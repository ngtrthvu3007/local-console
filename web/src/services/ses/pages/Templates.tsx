import { RegionName } from "@shared/components/RegionName.tsx";
import { PinServiceButton } from "@shared/components/PinServiceButton.tsx";
import { useState } from "react";
import { useCollectionParams } from "@shared/hooks/useCollectionParams.ts";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import type { EmailTemplateMetadata } from "@aws-sdk/client-sesv2";
import Table, { type TableProps } from "@shared/components/ResponsiveTable.tsx";
import { ActionBar, refreshAction, type BarAction } from "@shared/components/ActionBar.tsx";
import { EmptyState, emptyOrError } from "@shared/components/TableStates.tsx";
import { NOT_AVAILABLE, formatDate } from "@localconsole/core/shared";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useHelpPanel } from "@shared/hooks/useHelpPanel.ts";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { useOpenParam } from "@shared/hooks/useOpenParam.ts";
import { useSplitPanel } from "@shared/hooks/useSplitPanel.ts";
import { selectionLabels } from "@shared/tableAriaLabels.ts";
import { DeleteTemplatesModal } from "../components/DeleteTemplatesModal.tsx";
import { TemplatePanel } from "../components/TemplatePanel.tsx";
import { useTemplate, useTemplates } from "../hooks/useTemplates.ts";
import { SEARCH_PARAMS, sesRoutes } from "@localconsole/core/ses";
import { sesBaseCrumbs } from "../routes.ts";
import { SesHelp } from "../help.tsx";

const NAME_FIELD = "TemplateName";
const crumbs = [...sesBaseCrumbs, { text: "Templates", href: sesRoutes.templates }];

export function Templates() {
  useBreadcrumbs(crumbs);
  useHelpPanel(SesHelp);
  const { region } = useLoadedConfig();
  const { ref, compact } = useIsCompact();
  const templates = useTemplates();
  // Keep the templates themselves, not a flag, so the modal doesn't get stuck when the panel closes
  const [deleting, setDeleting] = useState<readonly EmailTemplateMetadata[] | null>(null);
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

  const { items, collectionProps, paginationProps, actions } =
    useCollectionParams<EmailTemplateMetadata>(templates.data ?? [], {
      filtering: { empty: emptyState },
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
      id: "delete",
      text: "Delete",
      disabled: !selected.length,
      onClick: () => setDeleting(selected),
    },
  ];

  const header = (
    <Header
      variant='awsui-h1-sticky'
      info={<PinServiceButton />}
      counter={templates.data ? `(${templates.data.length})` : undefined}
      description={<>Templates your app sends emails with.<br />Region: <RegionName region={region} />.</>}
      actions={<ActionBar compact={compact} actions={barActions} />}
    >
      Templates
    </Header>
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
        pagination={<Pagination {...paginationProps} />}
      />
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
