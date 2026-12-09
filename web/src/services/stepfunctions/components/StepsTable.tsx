import { useState } from "react";
import Box from "@cloudscape-design/components/box";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { ActionBar, refreshAction } from "@shared/components/ActionBar.tsx";
import jsonHighlight from "@cloudscape-design/code-view/highlight/json";
import { CodeSnippet } from "@shared/components/CodeSnippet.tsx";
import { StatusBadge } from "@shared/components/StatusBadge.tsx";
import Table, { type TableProps } from "@shared/components/ResponsiveTable.tsx";
import { EmptyState, emptyOrError, type FailableQuery } from "@shared/components/TableStates.tsx";
import {
  DETAIL_SEPARATOR,
  NOT_AVAILABLE,
  formatDate,
  reformatJson,
} from "@localconsole/core/shared";
import { ITEM_LIST_WIDTH_PX } from "@shared/constants.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { useOpenParam } from "@shared/hooks/useOpenParam.ts";
import { useSplitPanel } from "@shared/hooks/useSplitPanel.ts";
import { formatElapsed, type StepRow, SEARCH_PARAMS } from "@localconsole/core/stepfunctions";
import { COLLAPSE_CHILDREN_LIMIT, STEP_STATUS_STYLES, TRUNCATED_NOTE } from "../constants.ts";
import { TaskResourceLink } from "./TaskResourceLink.tsx";

const flatten = (rows: StepRow[]): StepRow[] =>
  rows.flatMap((row) => [row, ...flatten(row.children)]);

export function PayloadBlock({
  title,
  json,
  truncated,
}: {
  title: string;
  json?: string;
  truncated?: boolean;
}) {
  return (
    <SpaceBetween size='s'>
      <Header variant='h3'>{title}</Header>
      <CodeSnippet
        code={json === undefined ? NOT_AVAILABLE : reformatJson(json)}
        highlight={jsonHighlight}
        wrap
      />
      {truncated && <Box color='text-body-secondary'>{TRUNCATED_NOTE}</Box>}
    </SpaceBetween>
  );
}

function StepDetails({ step }: { step: StepRow }) {
  return (
    <SpaceBetween size='l'>
      {step.error && (
        <SpaceBetween size='s'>
          <Header variant='h3'>Error</Header>
          <CodeSnippet code={[step.error, step.cause].filter(Boolean).join("\n")} wrap />
        </SpaceBetween>
      )}
      {step.parameters !== undefined && (
        <PayloadBlock
          title='Parameters'
          json={step.parameters}
          truncated={step.parametersTruncated}
        />
      )}
      <PayloadBlock title='Input' json={step.input} truncated={step.inputTruncated} />
      <PayloadBlock title='Output' json={step.output} truncated={step.outputTruncated} />
    </SpaceBetween>
  );
}

interface Props {
  steps: StepRow[];
  query: FailableQuery & { isFetching: boolean; isLoading: boolean };
}

export function StepsTable({ steps, query }: Props) {
  const { ref, compact } = useIsCompact(ITEM_LIST_WIDTH_PX);
  const { openId, href, open, close } = useOpenParam(SEARCH_PARAMS.step);
  // User's choice; unset means oversized groups (Map with hundreds of iterations) start collapsed
  const [expandedByUser, setExpandedByUser] = useState<Readonly<Record<string, boolean>>>({});
  const all = flatten(steps);
  const openStep = all.find((step) => step.openable && step.id === openId);

  useSplitPanel(
    openStep
      ? {
          header: openStep.name,
          description: [
            openStep.type,
            STEP_STATUS_STYLES[openStep.status].label,
            formatElapsed(openStep.durationMs),
          ].join(DETAIL_SEPARATOR),
          onClose: close,
          body: <StepDetails step={openStep} />,
        }
      : null,
  );

  const nameCell = (step: StepRow) =>
    step.openable ? (
      <Link
        href={href(step.id)}
        onFollow={(event) => {
          event.preventDefault();
          open(step.id);
        }}
      >
        {step.id === openId ? <strong>{step.name}</strong> : step.name}
      </Link>
    ) : (
      // An element, not bare text: the narrow layout's SpaceBetween needs keyed children
      <span>{step.name}</span>
    );
  const resourceCell = (step: StepRow) =>
    step.resource ? <TaskResourceLink resource={step.resource} /> : NOT_AVAILABLE;
  const startedCell = (step: StepRow) => formatDate(step.startedAt);

  const wideColumns: TableProps.ColumnDefinition<StepRow>[] = [
    { id: "name", header: "Step", isRowHeader: true, cell: nameCell },
    { id: "type", header: "Type", cell: (step) => step.type },
    {
      id: "status",
      header: "Status",
      cell: (step) => <StatusBadge status={step.status} styles={STEP_STATUS_STYLES} />,
    },
    { id: "started", header: "Started", cell: startedCell },
    { id: "duration", header: "Duration", cell: (step) => formatElapsed(step.durationMs) },
    { id: "resource", header: "Resource", cell: resourceCell },
  ];
  const compactColumns: TableProps.ColumnDefinition<StepRow>[] = [
    {
      id: "name",
      header: "Step",
      isRowHeader: true,
      cell: (step) => (
        <div>
          <SpaceBetween size='xs' direction='horizontal'>
            {nameCell(step)}
            <StatusBadge status={step.status} styles={STEP_STATUS_STYLES} />
          </SpaceBetween>
          <Box variant='small' display='block' color='text-body-secondary'>
            {[step.type, formatElapsed(step.durationMs)].join(DETAIL_SEPARATOR)}
          </Box>
          {step.resource && (
            <Box variant='small' display='block'>
              {resourceCell(step)}
            </Box>
          )}
        </div>
      ),
    },
  ];

  const isExpandable = (step: StepRow) => step.children.length > 0;
  const expandedItems = all.filter(
    (step) =>
      isExpandable(step) &&
      (expandedByUser[step.id] ?? step.children.length <= COLLAPSE_CHILDREN_LIMIT),
  );

  const header = (
    <Header
      counter={query.isLoading ? undefined : `(${all.filter((step) => step.openable).length})`}
      actions={<ActionBar compact={compact} actions={[refreshAction(query)]} />}
    >
      Steps
    </Header>
  );

  return (
    <div ref={ref}>
      <Table
        variant='container'
        trackBy='id'
        items={steps}
        loading={query.isLoading}
        loadingText='Loading steps'
        columnDefinitions={compact ? compactColumns : wideColumns}
        wrapLines={compact}
        expandableRows={{
          getItemChildren: (step) => step.children,
          isItemExpandable: isExpandable,
          expandedItems,
          onExpandableItemToggle: ({ detail }) =>
            setExpandedByUser((current) => ({ ...current, [detail.item.id]: detail.expanded })),
        }}
        empty={emptyOrError(query, <EmptyState title='No steps yet' />)}
        header={header}
      />
    </div>
  );
}
