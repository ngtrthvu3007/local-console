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
import { GET_METHOD, LIST_METHOD } from "../constants.ts";
import { pageShape, required, requiredUnlessList, parseForm } from "../input.ts";
import { actOnFound, bulkResult, ok, page } from "../result.ts";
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

async function clusterNamed({ services }: ToolContext, id: string) {
  const row = (await services.docdb.listClusters()).find((candidate) => candidate.id === id);
  if (!row) throw clusterNotFound(id);
  return row;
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
    "Reads DocumentDB clusters (real MongoDB containers in Floci). method list: every cluster with status and endpoint; get: instances and connectivity: appConnectionString for apps and Lambda in the compose network, socatCommand that forwards the cluster to 127.0.0.1, localConnectionString for Compass or mongosh once it runs. Replace <password> with the master password, percent-encoded (# is %23, : is %3A).",
  inputSchema: z
    .strictObject({
      method: z.enum([LIST_METHOD, GET_METHOD]),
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

    const row = await clusterNamed(context, required(cluster, "cluster"));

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
    "Creates a DocumentDB cluster: Floci starts a real MongoDB container (the first one downloads the image, about 30 s). Read it with docdb_read_cluster until status is available. The master password you send enters your context. If an instance fails, the cluster stays and failures lists it.",
  inputSchema: z.strictObject({
    cluster: createFields.identifier.describe("Cluster identifier, like catalog."),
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
  handler: async ({ cluster, ...values }, context) => {
    const form = parseForm(
      createClusterSchema,
      { ...values, identifier: cluster, confirmPassword: values.password },
      { identifier: "cluster" },
    );
    const { id, failures } = await context.services.docdb.createCluster(form);

    return ok({ cluster: id, ...(failures.length && { failures }) }, clusterUrl(context, id));
  },
});

const deleteCluster = defineTool({
  name: "docdb_delete_cluster",
  description:
    "Deletes DocumentDB clusters with their instances. The MongoDB data goes with them; Floci leaves the Docker volume, named floci-aws-docdb-…, behind.",
  inputSchema: z.strictObject({ clusters: z.array(clusterId).min(1) }),
  annotations: DESTROYS,
  handler: async ({ clusters }, context) =>
    bulkResult(
      await actOnFound(
        clusters,
        (id) => clusterNamed(context, id),
        context.services.docdb.deleteClusters,
      ),
      context.consoleUrl(docdbRoutes.clusters),
    ),
});

export const DOCDB_TOOLS: ToolGroup = {
  id: DOCDB_SERVICE_ID,
  tools: [readCluster, createCluster, deleteCluster],
};
