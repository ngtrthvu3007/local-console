import Box from "@cloudscape-design/components/box";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import KeyValuePairs, {
  type KeyValuePairsProps,
} from "@cloudscape-design/components/key-value-pairs";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import { DetailPairs } from "@shared/components/DetailPairs.tsx";
import Table, { TwoLineCell, type TableProps } from "@shared/components/ResponsiveTable.tsx";
import { REDIS_ERROR_CODES } from "@server/routes/redis/contract.ts";
import { ActionBar, refreshAction } from "@shared/components/ActionBar.tsx";
import { CodeSamples } from "@shared/components/CodeSamples.tsx";
import { copyable } from "@shared/components/CopyButton.tsx";
import { EmptyState, ErrorState } from "@shared/components/TableStates.tsx";
import {
  NOT_AVAILABLE,
  formatBytes,
  formatDate,
  formatDuration,
  errorMessage,
} from "@localconsole/core/shared";
import { ITEM_LIST_WIDTH_PX } from "@shared/constants.ts";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { cacheSample } from "../codeSamples.ts";
import { LogGroupLink } from "../../logs/components/LogGroupLink.tsx";
import {
  CLUSTER_STATUS_AVAILABLE,
  engineLogGroup,
  addressText,
  composeConnectionString,
  connectionString,
  engineLabel,
  isTransitional,
  type Address,
  type Cluster,
  type ClusterNode,
} from "@localconsole/core/elasticache";
import { NODE_ROLE_LABELS } from "../constants.ts";
import { errorCode, useServerInfo } from "../hooks/useRedis.ts";
import { ClusterStatus } from "./ClusterStatus.tsx";

const CONNECT_COLUMNS = 3;
const SERVER_COLUMNS = 4;
const GENERAL_COLUMNS = 3;

const columnsFor = (compact: boolean, columns: number) => (compact ? 1 : columns);

function ConnectBlock({
  endpoint,
  readerEndpoint,
  compact,
}: {
  endpoint?: Address;
  readerEndpoint?: Address;
  compact: boolean;
}) {
  const { flociInternalUrl } = useLoadedConfig();
  const items: KeyValuePairsProps.Item[] = [
    { label: "Endpoint", value: copyable(endpoint && addressText(endpoint)) },
    { label: "Port", value: endpoint ? String(endpoint.port) : NOT_AVAILABLE },
    {
      label: "Connection string",
      value: copyable(endpoint && connectionString(endpoint)),
    },
  ];
  if (readerEndpoint && endpoint && addressText(readerEndpoint) !== addressText(endpoint)) {
    items.push({ label: "Reader endpoint", value: copyable(addressText(readerEndpoint)) });
  }
  return (
    <Container header={<Header variant='h2'>Connect</Header>}>
      <SpaceBetween size='m'>
        <KeyValuePairs columns={columnsFor(compact, CONNECT_COLUMNS)} items={items} />
        {endpoint && (
          <Box color='text-body-secondary'>
            From containers in the same docker compose:{" "}
            {copyable(composeConnectionString(endpoint, flociInternalUrl))}
          </Box>
        )}
        {endpoint && <CodeSamples sample={cacheSample(connectionString(endpoint))} />}
      </SpaceBetween>
    </Container>
  );
}

function ServerBlock({ cluster, compact }: { cluster: Cluster; compact: boolean }) {
  const info = useServerInfo(cluster.id, !isTransitional(cluster));

  const content = () => {
    if (isTransitional(cluster)) {
      return <StatusIndicator type='in-progress'>Cluster is {cluster.status}</StatusIndicator>;
    }
    if (errorCode(info.error) === REDIS_ERROR_CODES.unsupportedCluster) {
      return (
        <EmptyState title="Server info isn't available" description={errorMessage(info.error)} />
      );
    }
    if (info.isError) return <ErrorState error={info.error} onRetry={() => info.refetch()} />;
    const loading = <StatusIndicator type='loading'>Loading</StatusIndicator>;
    const data = info.data;
    const items: KeyValuePairsProps.Item[] = [
      { label: "Memory used", value: data ? formatBytes(data.memoryUsedBytes) : loading },
      // The console's own connection is counted too
      {
        label: "Connected clients",
        value: data ? data.clients.toLocaleString() : loading,
      },
      { label: "Keys", value: data ? data.keys.toLocaleString() : loading },
      {
        label: "Version",
        value: data ? `${engineLabel(data.engine)} ${data.version}` : loading,
      },
      { label: "Uptime", value: data ? formatDuration(data.uptimeSeconds) : loading },
    ];
    return <KeyValuePairs columns={columnsFor(compact, SERVER_COLUMNS)} items={items} />;
  };

  return (
    <Container
      header={
        <Header
          variant='h2'
          description='Live from the cluster. Connected clients include this console.'
          actions={<ActionBar compact={false} actions={[refreshAction(info)]} />}
        >
          Server
        </Header>
      }
    >
      {content()}
    </Container>
  );
}

export function DetailsTab({ cluster }: { cluster: Cluster }) {
  const { ref, compact } = useIsCompact(ITEM_LIST_WIDTH_PX);

  const generalItems: KeyValuePairsProps.Item[] = [
    { label: "Engine", value: engineLabel(cluster.engine) },
    { label: "Engine version", value: cluster.engineVersion ?? NOT_AVAILABLE },
    {
      label: "Status",
      value:
        cluster.status === CLUSTER_STATUS_AVAILABLE ? (
          cluster.status
        ) : (
          <ClusterStatus status={cluster.status} />
        ),
    },
    { label: "Cluster mode", value: cluster.clusterMode ? "On" : "Off" },
    { label: "Node type", value: cluster.nodeType ?? NOT_AVAILABLE },
    { label: "Created", value: formatDate(cluster.createdAt) },
  ];
  const wideItems: KeyValuePairsProps.Item[] = [
    { label: "ARN", value: copyable(cluster.arn) },
    { label: "Log group", value: <LogGroupLink name={engineLogGroup(cluster.id)} /> },
  ];

  const roleText = (node: ClusterNode) =>
    node.role ? (NODE_ROLE_LABELS[node.role] ?? node.role) : NOT_AVAILABLE;
  const nodeColumns: TableProps.ColumnDefinition<ClusterNode>[] = compact
    ? [
        {
          id: "node",
          header: "Node",
          isRowHeader: true,
          cell: (node) => (
            <TwoLineCell
              primary={
                <>
                  {node.id} <ClusterStatus status={node.status} />
                </>
              }
              secondary={roleText(node)}
            />
          ),
        },
      ]
    : [
        { id: "id", header: "Node ID", isRowHeader: true, cell: (node) => node.id },
        { id: "role", header: "Role", cell: roleText },
        {
          id: "status",
          header: "Status",
          cell: (node) =>
            node.status && node.status !== CLUSTER_STATUS_AVAILABLE ? (
              <ClusterStatus status={node.status} />
            ) : (
              NOT_AVAILABLE
            ),
        },
      ];

  return (
    <div ref={ref}>
      <SpaceBetween size='l'>
        <ConnectBlock
          endpoint={cluster.endpoint}
          readerEndpoint={cluster.readerEndpoint}
          compact={compact}
        />
        <ServerBlock cluster={cluster} compact={compact} />
        <Container header={<Header variant='h2'>General</Header>}>
          <DetailPairs
            columns={columnsFor(compact, GENERAL_COLUMNS)}
            wideItems={wideItems}
            items={generalItems}
          />
        </Container>
        <Table
          variant='container'
          items={cluster.nodes}
          trackBy='id'
          columnDefinitions={nodeColumns}
          wrapLines
          empty={<EmptyState title='No nodes' />}
          header={<Header counter={`(${cluster.nodes.length})`}>Nodes</Header>}
        />
      </SpaceBetween>
    </div>
  );
}
