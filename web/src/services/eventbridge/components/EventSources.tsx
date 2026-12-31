import { useCollection } from "@cloudscape-design/collection-hooks";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import Pagination from "@cloudscape-design/components/pagination";
import { useQuery } from "@tanstack/react-query";
import { Table, type TableProps } from "@shared/components/table";
import { useFollow } from "@shared/hooks";
import { usePageSize } from "@shared/settings.ts";
import { EVENTBRIDGE_QUERY_ROOT } from "../hooks/useBuses.ts";
import { useEventBridgeService } from "../hooks/useEventBridgeService.ts";
import { eventbridgeRoutes } from "@localconsole/core/eventbridge";

interface Row {
  id: string;
  type: "Rule" | "Schedule";
  name: string;
  where: string;
  href: string;
}

function NameCell({ row }: { row: Row }) {
  const follow = useFollow();

  return (
    <Link href={row.href} onFollow={follow}>
      {row.name}
    </Link>
  );
}

const COLUMNS: TableProps.ColumnDefinition<Row>[] = [
  { id: "name", header: "Name", isRowHeader: true, cell: (row) => <NameCell row={row} /> },
  { id: "type", header: "Type", cell: (row) => row.type },
  { id: "where", header: "Bus / group", cell: (row) => row.where },
];

export function EventSources({ targetArn }: { targetArn: string }) {
  const eventbridge = useEventBridgeService();

  // Under EventBridge's root key: creating / editing / deleting a rule or schedule refreshes this block too
  const sources = useQuery({
    queryKey: [EVENTBRIDGE_QUERY_ROOT, "sources", targetArn],
    queryFn: () => eventbridge.listEventSources((candidate) => candidate === targetArn),
  });

  const rows: Row[] = [
    ...(sources.data?.rules ?? []).map(({ bus, rule }) => ({
      id: `rule:${bus}/${rule}`,
      type: "Rule" as const,
      name: rule,
      where: bus,
      href: eventbridgeRoutes.rule(bus, rule),
    })),
    ...(sources.data?.schedules ?? []).map(({ group, name }) => ({
      id: `schedule:${group}/${name}`,
      type: "Schedule" as const,
      name,
      where: group,
      href: eventbridgeRoutes.schedule(group, name),
    })),
  ];

  const pageSize = usePageSize();
  const { items, paginationProps } = useCollection(rows, {
    pagination: { pageSize },
  });
  if (!rows.length) return null;

  return (
    <Table
      variant='container'
      trackBy='id'
      items={items}
      pagination={rows.length > pageSize ? <Pagination {...paginationProps} /> : undefined}
      columnDefinitions={COLUMNS}
      wrapLines
      header={
        <Header
          variant='h2'
          counter={`(${rows.length})`}
          description='EventBridge rules and schedules that send events here.'
        >
          EventBridge
        </Header>
      }
    />
  );
}
