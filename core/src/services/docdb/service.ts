import type { RDSClient } from "@aws-sdk/client-rds";
import { bindClient } from "#shared/utils/bindClient.ts";
import {
  addInstance,
  createCluster,
  deleteClusters,
  deleteInstances,
  listClusters,
} from "./operations/clusters.ts";

// DocumentDB dùng chung API (và client) với RDS
export const createDocDbService = (rds: RDSClient) =>
  bindClient(rds, { listClusters, createCluster, deleteClusters, addInstance, deleteInstances });
