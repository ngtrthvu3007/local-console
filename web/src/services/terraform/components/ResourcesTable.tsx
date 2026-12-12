import { useNavigate } from "react-router";
import Badge from "@cloudscape-design/components/badge";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import { BreakableText } from "@shared/components/BreakableText.tsx";
import Table, { type TableProps } from "@shared/components/ResponsiveTable.tsx";
import { EmptyState } from "@shared/components/TableStates.tsx";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { useFollow } from "@shared/hooks/useFollow.ts";
import { useSwitchRegion } from "@shared/hooks/useRegion.ts";
import { NOT_AVAILABLE } from "@localconsole/core/shared";
import type { ResourceRow, StateOutput } from "@localconsole/core/terraform";

function IdCell({ row }: { row: ResourceRow }) {
  const follow = useFollow();
  const navigate = useNavigate();
  const { region, serverRegion } = useLoadedConfig();
  const switchRegion = useSwitchRegion(serverRegion);

  if (!row.id) return NOT_AVAILABLE;
  const { href } = row;
  if (!href) return <BreakableText text={row.id} />;

  return (
    <Link
      href={href}
      onFollow={(event) => {
        if (!row.region || row.region === region) return follow(event);
        event.preventDefault();
        switchRegion(row.region, () => navigate(href));
      }}
    >
      <BreakableText text={row.id} />
    </Link>
  );
}

export function ResourcesTable({
  title,
  rows,
  showRegion,
}: {
  title: string;
  rows: ResourceRow[];
  showRegion: boolean;
}) {
  const columns: TableProps.ColumnDefinition<ResourceRow>[] = [
    { id: "address", header: "Address", isRowHeader: true, cell: (r) => r.address },
    { id: "type", header: "Type", cell: (r) => r.type },
    { id: "id", header: "ID", cell: (r) => <IdCell row={r} /> },
    ...(showRegion
      ? [{ id: "region", header: "Region", cell: (r: ResourceRow) => r.region ?? NOT_AVAILABLE }]
      : []),
  ];

  return (
    <Table
      variant='container'
      trackBy='address'
      items={rows}
      columnDefinitions={columns}
      wrapLines
      header={<Header counter={`(${rows.length})`}>{title}</Header>}
      empty={<EmptyState title={`No ${title.toLowerCase()}`} />}
    />
  );
}

export function OutputsTable({ outputs }: { outputs: StateOutput[] }) {
  const columns: TableProps.ColumnDefinition<StateOutput>[] = [
    { id: "name", header: "Name", isRowHeader: true, cell: (o) => o.name },
    { id: "sensitive", header: "Sensitive", cell: (o) => o.sensitive && <Badge>sensitive</Badge> },
  ];

  return (
    <Table
      variant='container'
      trackBy='name'
      items={outputs}
      columnDefinitions={columns}
      header={<Header counter={`(${outputs.length})`}>Outputs</Header>}
      empty={<EmptyState title='No outputs' />}
    />
  );
}
