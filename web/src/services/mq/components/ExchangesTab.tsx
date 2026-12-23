import Header from "@cloudscape-design/components/header";
import { ActionBar, refreshAction } from "@shared/components";
import {
  emptyOrError,
  EmptyState,
  Table,
  type TableProps,
  TwoLineCell,
} from "@shared/components/table";
import { useIsCompact } from "@shared/hooks";
import type { Exchange } from "@server/routes/rabbitmq/contract.ts";
import { ITEM_LIST_WIDTH_PX } from "@shared/constants.ts";
import { useExchanges, useOnUnauthorized } from "../hooks/useRabbit.ts";
import { exchangeLabel } from "./QueueModals.tsx";

const durableText = (exchange: Exchange) => (exchange.durable ? "Durable" : "Transient");

interface Props {
  broker: string;
  authorization: string;
  onUnauthorized: () => void;
}

// Read-only: exchanges are usually declared by the backend on startup
export function ExchangesTab({ broker, authorization, onUnauthorized }: Props) {
  const { ref, compact } = useIsCompact(ITEM_LIST_WIDTH_PX);
  const exchanges = useExchanges(broker, authorization);

  useOnUnauthorized(exchanges.error, onUnauthorized);

  const columns: TableProps.ColumnDefinition<Exchange>[] = compact
    ? [
        {
          id: "name",
          header: "Name",
          isRowHeader: true,
          cell: (exchange) => (
            <TwoLineCell
              primary={exchangeLabel(exchange.name)}
              secondary={[exchange.type, durableText(exchange)]}
            />
          ),
        },
      ]
    : [
        {
          id: "name",
          header: "Name",
          isRowHeader: true,
          cell: (exchange) => exchangeLabel(exchange.name),
        },
        { id: "type", header: "Type", cell: (exchange) => exchange.type },
        { id: "durable", header: "Durability", cell: durableText },
      ];

  return (
    <div ref={ref}>
      <Table
        variant='container'
        items={exchanges.data ?? []}
        trackBy='name'
        loading={exchanges.isLoading}
        loadingText='Loading exchanges'
        columnDefinitions={columns}
        wrapLines={compact}
        empty={emptyOrError(exchanges, <EmptyState title='No exchanges' />)}
        header={
          <Header
            counter={exchanges.data ? `(${exchanges.data.length})` : undefined}
            actions={<ActionBar compact={false} actions={[refreshAction(exchanges)]} />}
          >
            Exchanges
          </Header>
        }
      />
    </div>
  );
}
