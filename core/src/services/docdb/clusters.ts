import type { DBCluster, DBInstance } from "@aws-sdk/client-rds";
import { FLOCI_ACCOUNT_ID } from "#shared/constants.ts";
import {
  DOCDB_PORT,
  FLOCI_CONTAINER_PREFIX,
  FORWARD_CONTAINER_PREFIX,
  PASSWORD_PLACEHOLDER,
  SOCAT_IMAGE,
  USER_PLACEHOLDER,
} from "./constants.ts";

export interface ClusterRow {
  id: string;
  status?: string;
  endpoint?: string;
  readerEndpoint?: string;
  port: number;
  username?: string;
  engineVersion?: string;
  instances: DBInstance[];
}

// Floci returns empty DBClusterMembers, so group instances by their DBClusterIdentifier
export function groupClusters(clusters: DBCluster[], instances: DBInstance[]): ClusterRow[] {
  return clusters.map((cluster) => ({
    id: cluster.DBClusterIdentifier ?? "",
    status: cluster.Status,
    endpoint: cluster.Endpoint,
    readerEndpoint: cluster.ReaderEndpoint,
    port: cluster.Port ?? DOCDB_PORT,
    username: cluster.MasterUsername,
    engineVersion: cluster.EngineVersion,
    instances: instances.filter(
      (instance) => instance.DBClusterIdentifier === cluster.DBClusterIdentifier,
    ),
  }));
}

// Apps in compose / Lambda reach the endpoint directly (IP in the compose network). Floci has no TLS
export const appConnectionString = (
  row: Pick<ClusterRow, "endpoint" | "port">,
  user = USER_PLACEHOLDER,
) =>
  `mongodb://${user}:${PASSWORD_PLACEHOLDER}@${row.endpoint}:${row.port}/?directConnection=true&retryWrites=false`;

export const localConnectionString = (user = USER_PLACEHOLDER) =>
  `mongodb://${user}:${PASSWORD_PLACEHOLDER}@localhost:${DOCDB_PORT}/?directConnection=true`;

// Take the network from the MongoDB container itself so it doesn't depend on the compose folder name; target
// the container name so a recreated cluster still works; bind only 127.0.0.1 to stay off the LAN
export function socatCommand(cluster: string, region: string) {
  const container = `${FLOCI_CONTAINER_PREFIX}${FLOCI_ACCOUNT_ID}-${region}-${cluster}`;
  const network = `"$(docker inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}}{{end}}' ${container})"`;
  return [
    `docker run --rm -d --name ${FORWARD_CONTAINER_PREFIX}${cluster} \\`,
    `  --network ${network} \\`,
    `  -p 127.0.0.1:${DOCDB_PORT}:${DOCDB_PORT} ${SOCAT_IMAGE} \\`,
    `  tcp-listen:${DOCDB_PORT},fork,reuseaddr tcp-connect:${container}:${DOCDB_PORT}`,
  ].join("\n");
}

export const instanceId = (cluster: string, index: number) => `${cluster}-${index + 1}`;
