---
title: "Amazon ECS"
description: "Local Amazon ECS console for Floci. Run containers the way they run on ECS. Register task definitions, run one-off tasks or keep services running on Fargate, and read each container's logs. Everything runs as Docker containers in Floci."
---

# ![](/icons/services/ecs.svg) Amazon ECS

Run containers the way they run on ECS. Register task definitions, run one-off tasks or keep services running on Fargate, and read each container's logs. Everything runs as Docker containers in Floci.

## Features

### Clusters

- List clusters with service, running task and pending task counts; find by name.
- **Create cluster**, **Delete** one or several clusters.
- Cluster page with **Services** and **Tasks** tabs and a **Run task** button.
- **Connect** card with Node.js and Python samples that run a task on the cluster and read its status.
- **Stack: X** link to CloudFormation when the cluster was created by a stack.

### Services

- **Services** tab: status, desired and running counts, task definition.
- **Create** a Fargate service: name, desired tasks, task definition and revision, subnets, security groups. The service replaces any task that stops, so its task definition needs a long-running command; the sample task definition exits at once.
- **Update** desired tasks (0 stops every task and keeps the service) or the task definition revision.
- **Delete** one or several services.
- Service page: **Tasks**, **Events** and **Configuration** tabs (ARN, task definition, launch type, subnets, security groups, deployments with rollout state and running / desired counts).

### Tasks

- **Run task**: cluster, task definition and revision, number of tasks (1–10), subnets and security groups, and per-container command and environment variable overrides for this run only.
- **Tasks** tab filtered by desired status (running or stopped), with last status, task definition, started by, start time and exit code.
- **Stop** one or several tasks.
- Task page: status, stop code, stopped reason, timestamps and links to the cluster and task definition.
- **Containers** tab: last status, exit code, reason, image and overrides of each container.
- **Logs** tab: the container's CloudWatch Logs events, with a container picker, **Auto refresh** and a link to open the stream in CloudWatch Logs.

### Task definitions

- List families, filtered by Active or Inactive status; find by family.
- **Create new task definition** from JSON (the input of `RegisterTaskDefinition`), starting from a template that runs on Floci as is (Fargate, a small public image, logs to CloudWatch Logs).
- Revisions page, newest first: **Create new revision** (prefilled from the revision), **Deregister**, **Delete**.
- Revision page: overview (roles, network mode, CPU, memory), **Containers** tab (image, port mappings, command, environment variables, secrets, log settings) and **JSON** tab; **Run task** from the revision.
- Container secrets link to the Secrets Manager secret or Parameter Store parameter they read.

## Typical workflow

1. On **Task definitions**, choose **Create new task definition**. Edit the template's image and command, then choose **Create**.
2. On **Clusters**, choose **Create cluster**. Open it and choose **Run task**.
3. Pick the task definition, keep the default subnet and choose **Run task**.
4. Open the task from the **Tasks** tab and read its output on the **Logs** tab.
5. To keep it running, go back to the cluster's **Services** tab and choose **Create**.

## Works with

- [Amazon CloudWatch Logs](./logs): containers with the `awslogs` driver write there, and the task's Logs tab reads it.
- [AWS Secrets Manager](./secretsmanager): container secrets read from secrets.
- [AWS Systems Manager Parameter Store](./ssm): container secrets read from parameters.
- [Amazon EventBridge](./eventbridge): rules and schedules can run tasks.
- [AWS CloudFormation](./cloudformation): clusters, services and task definitions created by a stack link to it.

## MCP tools

| Tool                             | What it does                                                                                          |
| -------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `ecs_read_cluster`               | List clusters with their service and task counts, or get one.                                         |
| `ecs_read_service`               | List the services of a cluster, or get one with its network, deployments and events.                  |
| `ecs_read_task`                  | List running or stopped tasks, get one with its containers and overrides, or read a container's logs. |
| `ecs_read_task_definition`       | List families, the revisions of a family, or get one revision as JSON you can register again.         |
| `ecs_create_cluster`             | Create a cluster.                                                                                     |
| `ecs_delete_cluster`             | Delete clusters without services or tasks.                                                            |
| `ecs_create_service`             | Create a Fargate service from a task definition revision.                                             |
| `ecs_update_service`             | Change a service's desired count and / or revision.                                                   |
| `ecs_delete_service`             | Delete services and stop their tasks.                                                                 |
| `ecs_run_task`                   | Run 1 to 10 tasks, with command or environment overrides per container.                               |
| `ecs_stop_task`                  | Stop tasks.                                                                                           |
| `ecs_register_task_definition`   | Register a task definition revision from JSON, or the sample one.                                     |
| `ecs_deregister_task_definition` | Deregister revisions.                                                                                 |
| `ecs_delete_task_definition`     | Delete deregistered revisions.                                                                        |

See the [MCP guide](../guide/mcp).

## Limitations

- Tasks are real Docker containers, so an image is pulled the first time a task uses it. If the pull fails, the task stops with `TaskFailedToStart`, and you'll find the reason on the task page.
- When Floci restarts, it forgets running standalone tasks and every stopped task. Clusters, task definitions and services stay, and services start new tasks.
- Deleting a service stops its running tasks. You can't delete a cluster while it still has services or tasks.
- On update, Floci starts new tasks before it stops the old ones, so the running count takes a few seconds to settle.
- Floci keeps deleted revisions as **Delete in progress**.
- Floci creates a missing `awslogs-group` log group itself, where AWS would fail the task.
- Fargate task ports aren't published to your machine.
