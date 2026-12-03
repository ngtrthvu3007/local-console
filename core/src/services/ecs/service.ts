import type { ECSClient } from "@aws-sdk/client-ecs";
import type { LogsService } from "#services/logs/service.ts";
import { bindClient } from "#shared/utils/bindClient.ts";
import { createCluster, deleteClusters, getCluster, listClusters } from "./operations/clusters.ts";
import {
  createService,
  deleteServices,
  getService,
  listServices,
  updateService,
} from "./operations/services.ts";
import {
  deleteRevisions,
  deregisterRevisions,
  getTaskDefinition,
  listFamilies,
  listRevisions,
  registerTaskDefinition,
} from "./operations/taskDefinitions.ts";
import {
  getTask,
  getTaskLogs,
  listTasks,
  runTask,
  stopTasks,
  type LogTarget,
} from "./operations/tasks.ts";

interface EcsDeps {
  logs: LogsService;
}

export const createEcsService = (ecs: ECSClient, { logs }: EcsDeps) => ({
  ...bindClient(ecs, {
    listClusters,
    getCluster,
    createCluster,
    deleteClusters,

    listServices,
    getService,
    createService,
    updateService,
    deleteServices,

    listFamilies,
    listRevisions,
    getTaskDefinition,
    registerTaskDefinition,
    deregisterRevisions,
    deleteRevisions,

    listTasks,
    getTask,
    runTask,
    stopTasks,
  }),
  getTaskLogs: (target: LogTarget) => getTaskLogs(logs, target),
});
