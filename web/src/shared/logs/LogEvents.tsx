import { useState, type ReactNode } from "react";
import type { FilteredLogEvent } from "@aws-sdk/client-cloudwatch-logs";
import Button from "@cloudscape-design/components/button";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import SegmentedControl from "@cloudscape-design/components/segmented-control";
import TextFilter from "@cloudscape-design/components/text-filter";
import Toggle from "@cloudscape-design/components/toggle";
import { AutoRefreshToggle } from "../components/AutoRefreshToggle.tsx";
import { ResponsiveActions } from "../components/ResponsiveActions.tsx";
import Table, { type TableProps } from "../components/table/ResponsiveTable.tsx";
import { EmptyState, emptyOrError } from "../components/table/TableStates.tsx";
import { useFollow } from "../hooks/useFollow.ts";
import { useIsCompact } from "../hooks/useIsCompact.ts";
import { useAutoRefresh } from "../settings.ts";
import {
  DEFAULT_LOG_RANGE,
  LOG_RANGES,
  isErrorLine,
  type LogRangeId,
} from "@localconsole/core/logs";
import { DETAIL_SEPARATOR } from "@localconsole/core/shared";
import { logEventColumns } from "./columns.tsx";
import { useLogEvents } from "./useLogEvents.ts";

const RANGE_OPTIONS = LOG_RANGES.map((range) => ({ id: range.id, text: range.text }));
const ERRORS_ONLY_DESCRIPTION = "Showing errors among loaded events.";
const NO_ERRORS_TITLE = "No errors among loaded events.";

const eventId = (event: FilteredLogEvent) =>
  event.eventId ?? `${event.logStreamName}:${event.timestamp}:${event.message}`;

interface Props {
  logGroupName: string;
  title: string;
  description?: ReactNode;
  filterPlaceholder: string;
  empty: ReactNode;
  streamHref?: (stream: string) => string;
  actions?: ReactNode;
}

export function LogEvents({
  logGroupName,
  title,
  description,
  filterPlaceholder,
  empty,
  streamHref,
  actions,
}: Props) {
  const { ref, compact } = useIsCompact();
  const follow = useFollow();
  const [rangeId, setRangeId] = useState<LogRangeId>(DEFAULT_LOG_RANGE);
  const [filterText, setFilterText] = useState("");
  const [filterPattern, setFilterPattern] = useState("");
  const [autoRefresh, setAutoRefresh] = useAutoRefresh();
  const [errorsOnly, setErrorsOnly] = useState(false);
  const logs = useLogEvents(logGroupName, { rangeId, filterPattern, autoRefresh });
  const loaded = logs.data ?? [];
  const events = errorsOnly ? loaded.filter((event) => isErrorLine(event.message)) : loaded;

  const streamColumn: TableProps.ColumnDefinition<FilteredLogEvent> = {
    id: "stream",
    header: "Log stream",
    cell: ({ logStreamName }) =>
      streamHref && logStreamName ? (
        <Link href={streamHref(logStreamName)} onFollow={follow}>
          {logStreamName}
        </Link>
      ) : (
        logStreamName
      ),
  };

  const headerActions = (
    <ResponsiveActions>
      {actions}
      <SegmentedControl
        label='Range'
        options={RANGE_OPTIONS}
        selectedId={rangeId}
        onChange={({ detail }) => setRangeId(detail.selectedId as LogRangeId)}
      />
      <Toggle checked={errorsOnly} onChange={({ detail }) => setErrorsOnly(detail.checked)}>
        Errors only
      </Toggle>
      <AutoRefreshToggle checked={autoRefresh} onChange={setAutoRefresh} />
      {/* Auto refresh shouldn't spin the button every 5 seconds */}
      <Button
        iconName='refresh'
        ariaLabel='Refresh'
        loading={logs.isFetching && !autoRefresh}
        onClick={() => logs.refetch()}
      />
    </ResponsiveActions>
  );

  const headerDescription = errorsOnly ? (
    <>
      {description}
      {description && DETAIL_SEPARATOR}
      {ERRORS_ONLY_DESCRIPTION}
    </>
  ) : (
    description
  );

  const header = (
    <Header
      counter={logs.data ? `(${events.length})` : undefined}
      description={headerDescription}
      actions={headerActions}
    >
      {title}
    </Header>
  );

  const filter = (
    <TextFilter
      filteringText={filterText}
      filteringPlaceholder={filterPlaceholder}
      filteringAriaLabel={filterPlaceholder}
      onChange={({ detail }) => setFilterText(detail.filteringText)}
      onDelayedChange={({ detail }) => setFilterPattern(detail.filteringText.trim())}
    />
  );

  return (
    <div ref={ref}>
      <Table
        variant='container'
        items={events}
        trackBy={eventId}
        loading={logs.isLoading}
        loadingText='Loading log events'
        columnDefinitions={compact ? logEventColumns() : [...logEventColumns(), streamColumn]}
        wrapLines
        cellVerticalAlign='top'
        empty={emptyOrError(
          logs,
          errorsOnly && loaded.length ? <EmptyState title={NO_ERRORS_TITLE} /> : empty,
        )}
        header={header}
        filter={filter}
      />
    </div>
  );
}
