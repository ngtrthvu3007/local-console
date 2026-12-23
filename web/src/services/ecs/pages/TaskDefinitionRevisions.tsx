import { useState } from "react";
import { useParams } from "react-router";
import { useCollection } from "@cloudscape-design/collection-hooks";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import {
  ActionBar,
  type BarAction,
  pageState,
  refreshAction,
  StatusBadge,
} from "@shared/components";
import { selectionLabels, Table, type TableProps } from "@shared/components/table";
import { useBreadcrumbs, useFollow, useHelpPanel, useIsCompact } from "@shared/hooks";
import { TABLE_PAGE_SIZE } from "@shared/constants.ts";
import { taskDefinitionLabel, STATUS, type RevisionRow, ecsRoutes } from "@localconsole/core/ecs";
import { REVISION_STATUS_STYLES } from "../constants.ts";
import { EcsHelp } from "../help.tsx";
import { RevisionActionModal } from "../components/RevisionActionModal.tsx";
import { useRevisions } from "../hooks/useTaskDefinitions.ts";
import { familyCrumbs } from "../routes.ts";

const ARN_FIELD = "arn";

export function TaskDefinitionRevisions() {
  const { family = "" } = useParams();
  const follow = useFollow();
  const { ref, compact } = useIsCompact();
  const revisions = useRevisions(family);
  const [action, setAction] = useState<"deregister" | "delete">();

  useBreadcrumbs(familyCrumbs(family));
  useHelpPanel(EcsHelp);

  const { items, collectionProps, paginationProps, actions } = useCollection<RevisionRow>(
    revisions.data ?? [],
    { pagination: { pageSize: TABLE_PAGE_SIZE }, selection: { trackBy: ARN_FIELD } },
  );

  const state = pageState(revisions, {
    ready: Boolean(revisions.data?.length),
    notFound: revisions.data?.length === 0,
    title: `Task definition ${family} not found`,
    backHref: ecsRoutes.taskDefinitions,
    backText: "View task definitions",
  });
  if (state) return state;

  const selected = collectionProps.selectedItems ?? [];
  const allSelected = (status: RevisionRow["status"]) =>
    selected.length > 0 && selected.every((row) => row.status === status);
  const [latest] = revisions.data ?? [];
  const finish = () => {
    setAction(undefined);
    actions.setSelectedItems([]);
  };

  const columns: TableProps.ColumnDefinition<RevisionRow>[] = [
    {
      id: "revision",
      header: "Revision",
      isRowHeader: true,
      cell: (row) => (
        <Link href={ecsRoutes.revision(row.family, row.revision)} onFollow={follow}>
          {taskDefinitionLabel(row.arn)}
        </Link>
      ),
    },
    {
      id: "status",
      header: "Status",
      cell: (row) => <StatusBadge status={row.status} styles={REVISION_STATUS_STYLES} />,
    },
  ];

  // As in AWS: only Active revisions can be deregistered, only Inactive ones deleted
  const barActions: BarAction[] = [
    refreshAction(revisions),
    {
      id: "deregister",
      text: "Deregister",
      disabled: !allSelected(STATUS.active),
      onClick: () => setAction("deregister"),
    },
    {
      id: "delete",
      text: "Delete",
      disabled: !allSelected(STATUS.inactive),
      onClick: () => setAction("delete"),
    },
    {
      id: "create",
      text: "Create new revision",
      primary: true,
      href: ecsRoutes.createTaskDefinition(latest && taskDefinitionLabel(latest.arn)),
    },
  ];

  return (
    <div ref={ref}>
      <Table
        {...collectionProps}
        variant='full-page'
        selectionType='multi'
        ariaLabels={selectionLabels<RevisionRow>("revision", (row) => taskDefinitionLabel(row.arn))}
        trackBy={ARN_FIELD}
        items={items}
        columnDefinitions={columns}
        header={
          <Header
            variant='awsui-h1-sticky'
            counter={`(${revisions.data?.length ?? 0})`}
            description='Revisions of this task definition, newest first.'
            actions={<ActionBar compact={compact} actions={barActions} />}
          >
            {family}
          </Header>
        }
        pagination={<Pagination {...paginationProps} />}
      />
      {action && (
        <RevisionActionModal
          action={action}
          arns={selected.map((row) => row.arn)}
          onDismiss={() => setAction(undefined)}
          onDone={finish}
        />
      )}
    </div>
  );
}
