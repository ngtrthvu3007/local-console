import {
  CreateClusterCommand,
  DeleteClusterCommand,
  DescribeClustersCommand,
  paginateListClusters,
  type Cluster,
  type ECSClient,
} from "@aws-sdk/client-ecs";
import { chunks, collectPages } from "#shared/aws/pagination.ts";
import { runEach } from "#shared/utils/bulk.ts";
import { DESCRIBE_BATCH, STATUS } from "#services/ecs/constants.ts";

export interface ClusterRow {
  name: string;
  arn: string;
  activeServices: number;
  runningTasks: number;
  pendingTasks: number;
}

async function describeClusters(ecs: ECSClient, clusters: readonly string[]) {
  const batches = await Promise.all(
    chunks(clusters, DESCRIBE_BATCH.clusters).map(
      async (batch) => (await ecs.send(new DescribeClustersCommand({ clusters: batch }))).clusters,
    ),
  );
  return batches.flatMap((batch) => batch ?? []);
}

export const toClusterRow = (cluster: Cluster): ClusterRow => ({
  name: cluster.clusterName ?? "",
  arn: cluster.clusterArn ?? "",
  activeServices: cluster.activeServicesCount ?? 0,
  runningTasks: cluster.runningTasksCount ?? 0,
  pendingTasks: cluster.pendingTasksCount ?? 0,
});

// ListClusters returns only ARNs; DescribeClusters in batches for service / task counts
export async function listClusters(ecs: ECSClient) {
  const arns = await collectPages(
    paginateListClusters({ client: ecs }, {}),
    (page) => page.clusterArns,
  );
  return (await describeClusters(ecs, arns)).map(toClusterRow);
}

// Check this before ListTasks / ListServices: they return 400 for an unknown cluster,
// and Floci auto-creates a cluster named "default"
export async function getCluster(ecs: ECSClient, name: string) {
  const [cluster] = await describeClusters(ecs, [name]);
  return cluster && cluster.status !== STATUS.inactive ? cluster : null;
}

export async function createCluster(ecs: ECSClient, name: string) {
  await ecs.send(new CreateClusterCommand({ clusterName: name }));
  return name;
}

// Floci rejects clusters that still have services / tasks, like AWS; the error shows per cluster
export const deleteClusters = (ecs: ECSClient, names: readonly string[]) =>
  runEach(names, String, (name) => ecs.send(new DeleteClusterCommand({ cluster: name })));
