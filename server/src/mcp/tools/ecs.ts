import type {
  ContainerOverride,
  RegisterTaskDefinitionCommandInput,
  Service,
  Task,
  TaskDefinition,
} from "@aws-sdk/client-ecs";
import { z } from "zod";
import {
  CLUSTER_TABS,
  CREATE_SERVICE_DEFAULTS,
  createClusterSchema,
  DELETE_CLUSTERS_NOTE,
  DELETE_REVISIONS_NOTE,
  DELETE_SERVICES_NOTE,
  DEREGISTER_REVISIONS_NOTE,
  DESIRED_STATUSES,
  ECS_SERVICE_ID,
  ecsRoutes,
  awslogsTarget,
  clusterNameOf,
  LONG_RUNNING_SERVICE_NOTE,
  NO_AWSLOGS_TEXT,
  revisionText,
  revisionToSelect,
  ROLLING_UPDATE_NOTE,
  RUN_TASK_DEFAULTS,
  RUN_TASK_NOTE,
  runningContainerId,
  runTaskSchema,
  serviceSchema,
  STATUS,
  STOP_TASKS_NOTE,
  TASK_TABS,
  taskDefinitionFormSchema,
  taskDefinitionRefOf,
  taskIdOf,
  TASKS_NOT_KEPT,
  TEMPLATE_IMAGE,
  toClusterRow,
  toRunTaskInput,
  toServiceUpdate,
  updateServiceSchema,
  withDefaultNetwork,
  ZERO_DESIRED_NOTE,
  type ClusterRow,
} from "@localconsole/core/ecs";
import { enumOfKeys, withTab } from "@localconsole/core/shared";
import {
  APP_DATA_WARNING,
  ENVIRONMENT_WARNING,
  GET_METHOD,
  LIST_METHOD,
  MCP_PAGE_SIZE,
} from "../constants.ts";
import {
  awsPageShape,
  nameOf,
  onlyWith,
  pageShape,
  parseForm,
  renamedFormInput,
  required,
  requiredUnlessList,
  sentFields,
  withoutEmpty,
  rowsOf,
} from "../input.ts";
import { eventRow } from "../logEvents.ts";
import { actOnFound, bulkResult, ok, page } from "../result.ts";
import {
  CREATES,
  defineTool,
  DESTROYS,
  READ_ONLY,
  UPDATES,
  type ToolContext,
  type ToolGroup,
} from "../tool.ts";
import { agentText } from "../wording.ts";

const LOGS_METHOD = "logs";
const REVISIONS_METHOD = "revisions";
const FAMILY_STATUSES = [STATUS.active, STATUS.inactive] as const;
const STOP_TASK_SECONDS_NOTE = "Floci takes about 5 seconds per task.";
const DEFAULT_NETWORK_NOTE =
  "Without subnets and securityGroups it uses the default subnet and security group.";
const LATEST_REVISION_NOTE = "Without revision it uses the latest Active revision.";

const clusterName = nameOf("cluster").describe("Cluster name.");
const serviceName = nameOf("service").describe("Service name.");
const taskRef = nameOf("task").describe("Task ID or ARN.");
const familyName = nameOf("family").describe("Task definition family.");
const revisionNumber = z.int().min(1).describe("Task definition revision, for example 3.");
const networkShape = {
  subnets: z.array(z.string()).optional().describe("Subnet IDs."),
  securityGroups: z.array(z.string()).optional().describe("Security group IDs."),
};

const revisionLabel = (family: string, revision: number | string) => `${family}:${revision}`;
const revisionNotFound = (family: string, revision: number | string) =>
  `${revisionLabel(family, revision)} not found.`;

const clustersUrl = ({ consoleUrl }: ToolContext) => consoleUrl(ecsRoutes.clusters);
const clusterUrl = ({ consoleUrl }: ToolContext, cluster: string) =>
  consoleUrl(ecsRoutes.cluster(cluster));
const tasksUrl = ({ consoleUrl }: ToolContext, cluster: string) =>
  consoleUrl(ecsRoutes.cluster(cluster, CLUSTER_TABS.tasks));
const serviceUrl = ({ consoleUrl }: ToolContext, cluster: string, service: string) =>
  consoleUrl(ecsRoutes.service(cluster, service));
const taskUrl = ({ consoleUrl }: ToolContext, cluster: string, task: string) =>
  consoleUrl(ecsRoutes.task(cluster, taskIdOf(task)));

const definitionRef = (arn?: string) => taskDefinitionRefOf(arn ?? "");

const clusterView = (row: ClusterRow) => ({
  cluster: row.name,
  activeServices: row.activeServices,
  runningTasks: row.runningTasks,
  pendingTasks: row.pendingTasks,
});

const serviceView = (service: Service) =>
  withoutEmpty({
    service: service.serviceName,
    status: service.status,
    desiredCount: service.desiredCount,
    runningCount: service.runningCount,
    ...definitionRef(service.taskDefinition),
  });

const serviceDetails = (service: Service) =>
  withoutEmpty({
    ...serviceView(service),
    arn: service.serviceArn,
    pendingCount: service.pendingCount,
    launchType: service.launchType,
    subnets: service.networkConfiguration?.awsvpcConfiguration?.subnets,
    securityGroups: service.networkConfiguration?.awsvpcConfiguration?.securityGroups,
    createdAt: service.createdAt,
    deployments: (service.deployments ?? []).map((deployment) =>
      withoutEmpty({
        status: deployment.status,
        ...definitionRef(deployment.taskDefinition),
        rolloutState: deployment.rolloutState,
        runningCount: deployment.runningCount,
        desiredCount: deployment.desiredCount,
        createdAt: deployment.createdAt,
      }),
    ),
    events: (service.events ?? []).map(({ createdAt, message }) =>
      withoutEmpty({ createdAt, message }),
    ),
  });

const taskView = (task: Task) =>
  withoutEmpty({
    task: taskIdOf(task.taskArn ?? ""),
    lastStatus: task.lastStatus,
    desiredStatus: task.desiredStatus,
    ...definitionRef(task.taskDefinitionArn),
    startedBy: task.startedBy,
    createdAt: task.createdAt,
    startedAt: task.startedAt,
    stoppedAt: task.stoppedAt,
    stopCode: task.stopCode,
    stoppedReason: task.stoppedReason,
    containers: (task.containers ?? []).map(({ name, exitCode }) =>
      withoutEmpty({ name, exitCode }),
    ),
  });

const environmentOf = (override?: ContainerOverride) =>
  override?.environment?.length
    ? Object.fromEntries(override.environment.map(({ name, value }) => [name, value]))
    : undefined;

function taskDetails(task: Task) {
  const overrides = task.overrides?.containerOverrides ?? [];
  return withoutEmpty({
    ...taskView(task),
    arn: task.taskArn,
    cluster: clusterNameOf(task.clusterArn ?? ""),
    group: task.group,
    containers: (task.containers ?? []).map((container) => {
      const override = overrides.find(({ name }) => name === container.name);
      return withoutEmpty({
        name: container.name,
        exitCode: container.exitCode,
        lastStatus: container.lastStatus,
        reason: container.reason,
        image: container.image,
        runtimeId: runningContainerId(container),
        command: override?.command,
        environment: environmentOf(override),
      });
    }),
  });
}

async function serviceOrThrow({ services }: ToolContext, cluster: string, name: string) {
  const service = await services.ecs.getService(cluster, name);
  if (!service) throw new Error(`Service ${name} not found.`);
  return service;
}

async function taskOrThrow({ services }: ToolContext, cluster: string, task: string) {
  const found = await services.ecs.getTask(cluster, task);
  if (!found) throw new Error(`Task ${task} not found.`);
  return found;
}

async function definitionOrThrow({ services }: ToolContext, family: string, revision: number) {
  const definition = await services.ecs.getTaskDefinition(family, revision);
  if (!definition) throw new Error(revisionNotFound(family, revision));
  return definition;
}

async function revisionOrLatest({ services }: ToolContext, family: string, revision?: number) {
  if (revision !== undefined) return String(revision);

  const latest = revisionToSelect(await services.ecs.listRevisions(family), "");
  if (!latest) throw new Error(`Task definition ${family} has no active revision.`);
  return latest;
}

// Floci runs the task and drops an override for a container it doesn't know
function refuseUnknownContainers(
  { family = "", revision = 0, containerDefinitions = [] }: TaskDefinition,
  overrides: readonly { container: string }[],
) {
  const known = containerDefinitions.map(({ name }) => name);
  const unknown = overrides.find(({ container }) => !known.includes(container))?.container;
  if (unknown)
    throw new Error(
      `Container ${unknown} is not in ${revisionLabel(family, revision)}. It has: ${known.join(", ")}.`,
    );
}

async function networkOrDefault(
  { services }: ToolContext,
  subnets: string[] = [],
  securityGroups: string[] = [],
) {
  const { defaults } = await services.ec2.listNetworkOptions();
  return withDefaultNetwork({ subnets, securityGroups }, defaults);
}

const readCluster = defineTool({
  name: "ecs_read_cluster",
  description:
    "Reads ECS clusters. method list: every cluster with its count of active services, running and pending tasks; get: one cluster, with its ARN.",
  inputSchema: z
    .strictObject({
      method: z.enum([LIST_METHOD, GET_METHOD]),
      cluster: z.string().optional().describe("Cluster name. Required unless method is list."),
      ...pageShape,
    })
    .superRefine(requiredUnlessList("cluster")),
  annotations: READ_ONLY,
  handler: async ({ method, cluster, limit, nextToken }, context) => {
    const { ecs } = context.services;
    if (method === LIST_METHOD) {
      const { items, ...rest } = page(await ecs.listClusters(), limit, nextToken);
      return ok({ ...rest, items: items.map(clusterView) }, clustersUrl(context));
    }

    const name = required(cluster, "cluster");
    const found = await ecs.getCluster(name);
    if (!found) throw new Error(`Cluster ${name} not found.`);
    const row = toClusterRow(found);
    return ok({ ...clusterView(row), arn: row.arn }, clusterUrl(context, name));
  },
});

const readService = defineTool({
  name: "ecs_read_service",
  description:
    "Reads the services of a cluster. method list: every service with its desired and running count and task definition (family, revision); get: one service with its network, deployments and events (newest first).",
  inputSchema: z
    .strictObject({
      method: z.enum([LIST_METHOD, GET_METHOD]),
      cluster: clusterName,
      service: z.string().optional().describe("Service name. Required unless method is list."),
      ...pageShape,
    })
    .superRefine(requiredUnlessList("service")),
  annotations: READ_ONLY,
  handler: async ({ method, cluster, service, limit, nextToken }, context) => {
    if (method === LIST_METHOD) {
      const services = await context.services.ecs.listServices(cluster);
      const { items, ...rest } = page(services, limit, nextToken);
      return ok({ ...rest, items: items.map(serviceView) }, clusterUrl(context, cluster));
    }

    const name = required(service, "service");
    const found = await serviceOrThrow(context, cluster, name);
    return ok(serviceDetails(found), serviceUrl(context, cluster, name));
  },
});

const readTask = defineTool({
  name: "ecs_read_task",
  description: `Reads the tasks of a cluster. method list: tasks with desiredStatus (default RUNNING), optionally of one service, newest first; get: one task with each container's status, exit code, image and the command / environment override of this run, plus the Docker container ID (runtimeId) while it runs; logs: the CloudWatch Logs events of a container (default: the first one that sends logs), newest first; nextToken gives older ones. group and stream can be read further with the logs tools. ${TASKS_NOT_KEPT} ${ENVIRONMENT_WARNING} ${APP_DATA_WARNING}`,
  inputSchema: z
    .strictObject({
      method: z.enum([LIST_METHOD, GET_METHOD, LOGS_METHOD]),
      cluster: clusterName,
      task: taskRef.optional().describe("Task ID or ARN. Required unless method is list."),
      desiredStatus: enumOfKeys(DESIRED_STATUSES).default(STATUS.running),
      service: z.string().optional().describe("Only the tasks of this service, for list."),
      container: z.string().optional().describe("Container name, for logs."),
      ...awsPageShape,
      nextToken: awsPageShape.nextToken.describe("From the previous page, sent back as is."),
    })
    .superRefine(requiredUnlessList("task"))
    .superRefine(onlyWith("method", { service: [LIST_METHOD], container: [LOGS_METHOD] })),
  annotations: READ_ONLY,
  handler: async (
    { method, cluster, task, desiredStatus, service, container, limit, nextToken },
    context,
  ) => {
    if (method === LIST_METHOD) {
      pageShape.nextToken.parse(nextToken);
      const tasks = await context.services.ecs.listTasks(cluster, {
        desiredStatus,
        serviceName: service,
      });
      const { items, ...rest } = page(tasks, limit, nextToken);
      return ok({ ...rest, items: items.map(taskView) }, tasksUrl(context, cluster));
    }

    const ref = required(task, "task");
    const found = await taskOrThrow(context, cluster, ref);
    if (method === GET_METHOD) return ok(taskDetails(found), taskUrl(context, cluster, ref));

    const { family, revision } = definitionRef(found.taskDefinitionArn);
    const definition = await definitionOrThrow(context, family, required(revision, "revision"));
    const taskId = taskIdOf(found.taskArn ?? ref);
    const targets = (definition.containerDefinitions ?? []).flatMap((candidate) => {
      const target = awslogsTarget(candidate, taskId);
      return target ? [{ name: candidate.name, ...target }] : [];
    });
    const target = container ? targets.find(({ name }) => name === container) : targets[0];
    if (!target) throw new Error(NO_AWSLOGS_TEXT);

    const { group, stream } = target;
    const url = context.consoleUrl(
      withTab(ecsRoutes.task(cluster, taskId), TASK_TABS.logs, TASK_TABS.containers),
    );
    const { logs } = context.services;
    if (!(await logs.logGroupExists(group))) return ok({ group, stream, items: [] }, url);

    const { events, backwardToken } = await logs.getStreamEventsPage({
      group,
      stream,
      token: nextToken,
      limit: limit ?? MCP_PAGE_SIZE,
    });
    return ok(
      {
        group,
        stream,
        items: [...events].reverse().map(eventRow),
        ...(backwardToken && { nextToken: backwardToken }),
      },
      url,
    );
  },
});

const readTaskDefinition = defineTool({
  name: "ecs_read_task_definition",
  description: `Reads task definitions. method list: families with status (default ACTIVE); revisions: the revisions of a family with their status; get: one revision; taskDefinition can be sent back to ecs_register_task_definition as json. ${ENVIRONMENT_WARNING}`,
  inputSchema: z
    .strictObject({
      method: z.enum([LIST_METHOD, REVISIONS_METHOD, GET_METHOD]),
      family: z
        .string()
        .optional()
        .describe("Task definition family. Required unless method is list."),
      revision: revisionNumber
        .optional()
        .describe("Revision, for get. Default: the latest Active one."),
      status: z
        .enum(FAMILY_STATUSES)
        .optional()
        .describe("list: default ACTIVE. revisions: keeps only this status."),
      ...pageShape,
    })
    .superRefine(requiredUnlessList("family"))
    .superRefine(
      onlyWith("method", { revision: [GET_METHOD], status: [LIST_METHOD, REVISIONS_METHOD] }),
    ),
  annotations: READ_ONLY,
  handler: async ({ method, family, revision, status, limit, nextToken }, context) => {
    const { ecs } = context.services;
    if (method === LIST_METHOD) {
      const families = await ecs.listFamilies(status ?? STATUS.active);
      return ok(page(families, limit, nextToken), context.consoleUrl(ecsRoutes.taskDefinitions));
    }

    const name = required(family, "family");
    if (method === REVISIONS_METHOD) {
      const revisions = (await ecs.listRevisions(name)).filter(
        (row) => status === undefined || row.status === status,
      );
      const { items, ...rest } = page(revisions, limit, nextToken);

      return ok(
        { ...rest, items: items.map((row) => ({ revision: row.revision, status: row.status })) },
        context.consoleUrl(ecsRoutes.family(name)),
      );
    }

    const number = Number(await revisionOrLatest(context, name, revision));
    const definition = await definitionOrThrow(context, name, number);
    return ok(
      {
        family: name,
        revision: number,
        status: definition.status,
        taskDefinition: JSON.parse(revisionText(definition)),
      },
      context.consoleUrl(ecsRoutes.revision(name, number)),
    );
  },
});

const createCluster = defineTool({
  name: "ecs_create_cluster",
  description: "Creates an ECS cluster. A cluster with that name is not changed: existed is true.",
  inputSchema: renamedFormInput(
    createClusterSchema,
    {},
    {},
    { name: { to: "cluster", describe: "Name of the new cluster." } },
  ),
  annotations: CREATES,
  handler: async ({ name }, context) => {
    const { ecs } = context.services;
    const existed = Boolean(await ecs.getCluster(name));
    if (!existed) await ecs.createCluster(name);
    return ok({ cluster: name, ...(existed && { existed }) }, clusterUrl(context, name));
  },
});

const deleteCluster = defineTool({
  name: "ecs_delete_cluster",
  description: `Deletes clusters. ${DELETE_CLUSTERS_NOTE}`,
  inputSchema: z.strictObject({ clusters: z.array(clusterName).min(1) }),
  annotations: DESTROYS,
  handler: async ({ clusters }, context) =>
    bulkResult(await context.services.ecs.deleteClusters(clusters), clustersUrl(context)),
});

const createService = defineTool({
  name: "ecs_create_service",
  description: `Creates a Fargate service that keeps desiredCount tasks running (default 1). ${LONG_RUNNING_SERVICE_NOTE} ${LATEST_REVISION_NOTE} ${DEFAULT_NETWORK_NOTE}`,
  inputSchema: z.strictObject({
    cluster: clusterName,
    service: serviceName.describe("Name of the new service."),
    family: familyName,
    revision: revisionNumber.optional(),
    desiredCount: serviceSchema.shape.desiredCount.optional(),
    ...networkShape,
  }),
  annotations: CREATES,
  handler: async ({ cluster, service, family, revision, desiredCount, ...network }, context) => {
    if (await context.services.ecs.getService(cluster, service))
      throw new Error(
        `Service ${service} already exists in cluster ${cluster}: change it with ecs_update_service.`,
      );
    const values = parseForm(
      serviceSchema,
      {
        ...CREATE_SERVICE_DEFAULTS,
        ...sentFields({ desiredCount }),
        ...(await networkOrDefault(context, network.subnets, network.securityGroups)),
        name: service,
        family,
        revision: await revisionOrLatest(context, family, revision),
      },
      { name: "service" },
    );
    await context.services.ecs.createService(cluster, values);
    return ok({ cluster, service }, serviceUrl(context, cluster, service));
  },
});

async function definitionChange(
  context: ToolContext,
  cluster: string,
  service: string,
  family?: string,
  revision?: number,
) {
  const name =
    family ??
    definitionRef((await serviceOrThrow(context, cluster, service)).taskDefinition).family;
  return { family: name, revision: await revisionOrLatest(context, name, revision) };
}

const updateService = defineTool({
  name: "ecs_update_service",
  description: `Changes a service: desiredCount (${ZERO_DESIRED_NOTE}) and / or the task definition it runs. Only revision keeps the service's family; only family takes its latest Active revision. Fields not sent keep their value. ${ROLLING_UPDATE_NOTE}`,
  inputSchema: z
    .strictObject({
      cluster: clusterName,
      service: serviceName,
      desiredCount: updateServiceSchema.shape.desiredCount.optional(),
      family: familyName.optional(),
      revision: revisionNumber.optional(),
    })
    .refine(
      ({ desiredCount, family, revision }) =>
        [desiredCount, family, revision].some((value) => value !== undefined),
      { message: "Send desiredCount, family or revision." },
    ),
  annotations: UPDATES,
  handler: async ({ cluster, service, desiredCount, family, revision }, context) => {
    const definition =
      family === undefined && revision === undefined
        ? {}
        : await definitionChange(context, cluster, service, family, revision);
    const values = updateServiceSchema
      .partial()
      .parse({ ...sentFields({ desiredCount }), ...definition });
    await context.services.ecs.updateService(cluster, service, toServiceUpdate(values));

    return ok(
      withoutEmpty({
        service,
        desiredCount: values.desiredCount,
        family: values.family,
        revision: values.revision && Number(values.revision),
      }),
      serviceUrl(context, cluster, service),
    );
  },
});

const deleteService = defineTool({
  name: "ecs_delete_service",
  description: `Deletes services, even with running tasks. ${DELETE_SERVICES_NOTE} ${STOP_TASK_SECONDS_NOTE}`,
  inputSchema: z.strictObject({ cluster: clusterName, services: z.array(serviceName).min(1) }),
  annotations: DESTROYS,
  handler: async ({ cluster, services }, context) =>
    bulkResult(
      await context.services.ecs.deleteServices(cluster, services),
      clusterUrl(context, cluster),
    ),
});

const runTask = defineTool({
  name: "ecs_run_task",
  description: `Runs 1 to 10 tasks (count, default 1) of a task definition on Fargate. ${agentText(RUN_TASK_NOTE)} It returns at once with the task IDs: read them with ecs_read_task method get. overrides change the command or add environment variables of some containers for this run only. ${LATEST_REVISION_NOTE} ${DEFAULT_NETWORK_NOTE}`,
  inputSchema: z.strictObject({
    cluster: clusterName,
    family: familyName,
    revision: revisionNumber.optional(),
    count: runTaskSchema.shape.count.optional(),
    ...networkShape,
    overrides: z
      .array(
        z.strictObject({
          container: nameOf("container").describe("Container name in the task definition."),
          command: z
            .array(z.string())
            .optional()
            .describe('Replaces the command, for example ["sh","-c","echo hi"].'),
          environment: z
            .record(z.string(), z.string())
            .optional()
            .describe('Adds environment variables, for example {"MODE":"dev"}.'),
        }),
      )
      .default([]),
  }),
  annotations: CREATES,
  handler: async (
    { cluster, family, revision: sentRevision, count, overrides, ...network },
    context,
  ) => {
    const revision = await revisionOrLatest(context, family, sentRevision);
    if (overrides.length) {
      const definition = await definitionOrThrow(context, family, Number(revision));
      refuseUnknownContainers(definition, overrides);
    }

    const values = runTaskSchema.parse({
      ...RUN_TASK_DEFAULTS,
      ...sentFields({ count }),
      ...(await networkOrDefault(context, network.subnets, network.securityGroups)),
      cluster,
      family,
      revision,
      overrides: overrides.map(({ container, command, environment = {} }) => ({
        container,
        command: command ? JSON.stringify(command) : "",
        environment: rowsOf(environment),
      })),
    });
    const outcome = await context.services.ecs.runTask(toRunTaskInput(values));

    return bulkResult(outcome, tasksUrl(context, cluster), {
      tasks: outcome.tasks.map((task) => taskIdOf(task.taskArn ?? "")),
    });
  },
});

const stopTask = defineTool({
  name: "ecs_stop_task",
  description: `Stops tasks. ${STOP_TASKS_NOTE} ${STOP_TASK_SECONDS_NOTE}`,
  inputSchema: z.strictObject({
    cluster: clusterName,
    tasks: z.array(taskRef).min(1).describe("Task IDs or ARNs."),
  }),
  annotations: DESTROYS,
  handler: async ({ cluster, tasks }, context) =>
    bulkResult(await context.services.ecs.stopTasks(cluster, tasks), tasksUrl(context, cluster)),
});

const registerTaskDefinition = defineTool({
  name: "ecs_register_task_definition",
  description:
    "Registers a new revision of a task definition from json, the input of RegisterTaskDefinition (family and containerDefinitions are required). To change a revision, read it with ecs_read_task_definition method get and send its taskDefinition back changed.",
  inputSchema: z.strictObject({
    json: z
      .looseObject({})
      .describe(
        `For example {"family":"worker","containerDefinitions":[{"name":"main","image":"${TEMPLATE_IMAGE}","essential":true}]}. Give the image a tag.`,
      ),
  }),
  annotations: CREATES,
  handler: async ({ json }, context) => {
    const { ecs } = context.services;
    const values = taskDefinitionFormSchema.parse({
      json: JSON.stringify(json),
    });
    const { family, revision } = await ecs.registerTaskDefinition(
      values.json as RegisterTaskDefinitionCommandInput,
    );
    return ok({ family, revision }, context.consoleUrl(ecsRoutes.revision(family, revision)));
  },
});

async function revisionAction(
  context: ToolContext,
  family: string,
  revisions: number[],
  action: (arns: readonly string[]) => Promise<{ count: number; failures: string[] }>,
) {
  const rows = await context.services.ecs.listRevisions(family);
  const arnOf = async (label: string) => {
    const row = rows.find(({ revision }) => revisionLabel(family, revision) === label);
    if (!row) throw new Error(`${label} not found.`);
    return row.arn;
  };

  return bulkResult(
    await actOnFound(
      revisions.map((revision) => revisionLabel(family, revision)),
      arnOf,
      action,
    ),
    context.consoleUrl(ecsRoutes.family(family)),
  );
}

const revisionsInput = z.strictObject({
  family: familyName,
  revisions: z.array(revisionNumber).min(1),
});

const deregisterTaskDefinition = defineTool({
  name: "ecs_deregister_task_definition",
  description: `Deregisters revisions of a task definition (they become INACTIVE). ${DEREGISTER_REVISIONS_NOTE}`,
  inputSchema: revisionsInput,
  annotations: DESTROYS,
  handler: async ({ family, revisions }, context) =>
    revisionAction(context, family, revisions, context.services.ecs.deregisterRevisions),
});

const deleteTaskDefinition = defineTool({
  name: "ecs_delete_task_definition",
  description: `Deletes revisions of a task definition; deregister them first. ${DELETE_REVISIONS_NOTE}`,
  inputSchema: revisionsInput,
  annotations: DESTROYS,
  handler: async ({ family, revisions }, context) =>
    revisionAction(context, family, revisions, context.services.ecs.deleteRevisions),
});

export const ECS_TOOLS: ToolGroup = {
  id: ECS_SERVICE_ID,
  tools: [
    readCluster,
    readService,
    readTask,
    readTaskDefinition,
    createCluster,
    deleteCluster,
    createService,
    updateService,
    deleteService,
    runTask,
    stopTask,
    registerTaskDefinition,
    deregisterTaskDefinition,
    deleteTaskDefinition,
  ],
};
