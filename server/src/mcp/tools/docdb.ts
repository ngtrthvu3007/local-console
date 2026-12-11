import type { DBInstance } from "@aws-sdk/client-rds";
import { z } from "zod";
import {
  appConnectionString,
  type ClusterRow,
  CREATE_CLUSTER_DEFAULTS,
  createClusterSchema,
  DOCDB_SERVICE_ID,
  docdbRoutes,
  localConnectionString,
  socatCommand,
} from "@localconsole/core/docdb";
import { LIST_METHOD } from "../constants.ts";
import { pageShape, required, requiredUnlessList } from "../input.ts";
import { bulkResult, ok, page } from "../result.ts";
import {
  CREATES,
  defineTool,
  DESTROYS,
  READ_ONLY,
  type ToolContext,
  type ToolGroup,
} from "../tool.ts";

const clusterId = z
  .string()
  .trim()
  .min(1, "Enter a cluster identifier.")
  .describe("Cluster identifier, like catalog.");
const createFields = createClusterSchema.shape;

const clusterNotFound = (id: string) => new Error(`Cluster ${id} not found.`);

const clusterUrl = ({ consoleUrl }: ToolContext, id: string) => consoleUrl(docdbRoutes.cluster(id));

async function clustersNamed({ services }: ToolContext, ids: readonly string[]) {
  const rows = await services.docdb.listClusters();

  return ids.map((id) => {
    const row = rows.find((candidate) => candidate.id === id);
    if (!row) throw clusterNotFound(id);
    return row;
  });
}

const instanceRow = (instance: DBInstance) => ({
  id: instance.DBInstanceIdentifier,
  instanceClass: instance.DBInstanceClass,
  status: instance.DBInstanceStatus,
});

const clusterSummary = (row: ClusterRow) => ({
  id: row.id,
  status: row.status,
  endpoint: row.endpoint,
  port: row.port,
  engineVersion: row.engineVersion,
  instances: row.instances.length,
});

const readCluster = defineTool({
  name: "docdb_read_cluster",
  description:
    "Reads DocumentDB clusters (real MongoDB containers in Floci). method list: every cluster with its status and endpoint; get: one cluster with its instances and the Connectivity tab: appConnectionString for apps and Lambda in the compose network, socatCommand that forwards the cluster to 127.0.0.1 on your machine, and localConnectionString for Compass or mongosh once it runs. Replace <password> with the master password.",
  inputSchema: z
    .object({
      method: z.enum([LIST_METHOD, "get"]),
      cluster: clusterId.optional().describe("Cluster identifier. Required for get."),
      ...pageShape,
    })
    .superRefine(requiredUnlessList("cluster")),
  annotations: READ_ONLY,
  handler: async ({ method, cluster, limit, nextToken }, context) => {
    const { docdb, region } = context.services;
    if (method === LIST_METHOD) {
      const { items, ...rest } = page(await docdb.listClusters(), limit, nextToken);

      return ok(
        { ...rest, items: items.map(clusterSummary) },
        context.consoleUrl(docdbRoutes.clusters),
      );
    }

    const [row] = await clustersNamed(context, [required(cluster, "cluster")]);

    return ok(
      {
        ...clusterSummary(row),
        readerEndpoint: row.readerEndpoint,
        username: row.username,
        instances: row.instances.map(instanceRow),
        appConnectionString: appConnectionString(row, row.username),
        socatCommand: socatCommand(row.id, region),
        localConnectionString: localConnectionString(row.username),
      },
      clusterUrl(context, row.id),
    );
  },
});

const createCluster = defineTool({
  name: "docdb_create_cluster",
  description:
    "Creates a DocumentDB cluster, like Create cluster in the console: Floci starts a real MongoDB container (the first one downloads the image and takes about 30 s). Read it with docdb_read_cluster until status is available. The master password you send enters your context. If an instance fails, the cluster stays and failures lists the instance.",
  inputSchema: z.strictObject({
    identifier: createFields.identifier.describe("Cluster identifier, like catalog."),
    username: createFields.username.describe("Master username, letters and numbers."),
    password: createFields.password.describe(
      'Master password, 8–100 printable ASCII characters except /, " and @.',
    ),
    instanceClass: createFields.instanceClass.default(CREATE_CLUSTER_DEFAULTS.instanceClass),
    instanceCount: createFields.instanceCount
      .prefault(CREATE_CLUSTER_DEFAULTS.instanceCount)
      .describe("Number of instances, 1–16. On Floci an instance is only a record."),
  }),
  annotations: CREATES,
  handler: async (values, context) => {
    const cluster = createClusterSchema.parse({ ...values, confirmPassword: values.password });
    const { id, failures } = await context.services.docdb.createCluster(cluster);

    return ok({ id, ...(failures.length && { failures }) }, clusterUrl(context, id));
  },
});

const deleteCluster = defineTool({
  name: "docdb_delete_cluster",
  description:
    "Deletes DocumentDB clusters with their instances, like Delete in the console. The MongoDB data goes with them.",
  inputSchema: z.strictObject({ identifiers: z.array(clusterId).min(1) }),
  annotations: DESTROYS,
  handler: async ({ identifiers }, context) =>
    bulkResult(
      await context.services.docdb.deleteClusters(await clustersNamed(context, identifiers)),
      context.consoleUrl(docdbRoutes.clusters),
    ),
});

export const DOCDB_TOOLS: ToolGroup = {
  id: DOCDB_SERVICE_ID,
  tools: [readCluster, createCluster, deleteCluster],
};
