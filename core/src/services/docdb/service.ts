import type { RDSClient } from "@aws-sdk/client-rds";
import { bindClient } from "#shared/utils/bindClient.ts";
import {
  addInstance,
  createCluster,
  deleteClusters,
  deleteInstances,
  listClusters,
} from "./operations/clusters.ts";

export const createDocDbService = (rds: RDSClient) =>
  bindClient(rds, { listClusters, createCluster, deleteClusters, addInstance, deleteInstances });
