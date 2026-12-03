import { fillPath, servicePath, withQuery, withTab } from "#shared/utils/paths.ts";

export const ECS_SERVICE_ID = "ecs";

export const CLUSTER_TABS = { services: "services", tasks: "tasks" } as const;
export const SERVICE_TABS = {
  tasks: "tasks",
  events: "events",
  configuration: "configuration",
} as const;
export const TASK_TABS = { containers: "containers", logs: "logs" } as const;
export const REVISION_TABS = { containers: "containers", json: "json" } as const;

export const SEARCH_PARAMS = {
  cluster: "cluster",
  taskDefinition: "taskDefinition",
  from: "from",
} as const;

export const ECS_ROUTE_PATTERNS = {
  clusters: "clusters",
  cluster: "clusters/:cluster",
  runTask: "run-task",
  task: "clusters/:cluster/tasks/:taskId",
  createService: "clusters/:cluster/services/create",
  service: "clusters/:cluster/services/:service",
  taskDefinitions: "task-definitions",
  createTaskDefinition: "task-definitions/create",
  family: "task-definitions/:family",
  revision: "task-definitions/:family/:revision",
} as const;

const fullPath = servicePath(ECS_SERVICE_ID);

export const ecsRoutes = {
  clusters: fullPath(ECS_ROUTE_PATTERNS.clusters),
  cluster: (cluster: string, tab?: (typeof CLUSTER_TABS)[keyof typeof CLUSTER_TABS]) =>
    withTab(
      fillPath(fullPath(ECS_ROUTE_PATTERNS.cluster), { cluster }),
      tab,
      CLUSTER_TABS.services,
    ),
  runTask: (prefill: { cluster?: string; taskDefinition?: string } = {}) =>
    withQuery(fullPath(ECS_ROUTE_PATTERNS.runTask), {
      [SEARCH_PARAMS.cluster]: prefill.cluster,
      [SEARCH_PARAMS.taskDefinition]: prefill.taskDefinition,
    }),
  task: (cluster: string, taskId: string) =>
    fillPath(fullPath(ECS_ROUTE_PATTERNS.task), { cluster, taskId }),
  createService: (cluster: string) =>
    fillPath(fullPath(ECS_ROUTE_PATTERNS.createService), { cluster }),
  service: (cluster: string, service: string) =>
    fillPath(fullPath(ECS_ROUTE_PATTERNS.service), { cluster, service }),
  taskDefinitions: fullPath(ECS_ROUTE_PATTERNS.taskDefinitions),
  // from: "<family>:<revision>" để điền sẵn khi tạo revision mới
  createTaskDefinition: (from?: string) =>
    withQuery(fullPath(ECS_ROUTE_PATTERNS.createTaskDefinition), { [SEARCH_PARAMS.from]: from }),
  family: (family: string) => fillPath(fullPath(ECS_ROUTE_PATTERNS.family), { family }),
  // Không có revision (ARN trỏ family) thì về danh sách revision của family
  revision: (family: string, revision?: number) =>
    revision === undefined
      ? fillPath(fullPath(ECS_ROUTE_PATTERNS.family), { family })
      : fillPath(fullPath(ECS_ROUTE_PATTERNS.revision), { family, revision: String(revision) }),
};
