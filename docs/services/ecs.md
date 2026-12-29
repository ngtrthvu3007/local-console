---
title: "Amazon ECS"
description: "Local Amazon ECS console for Floci. Run containers the way they run on ECS. Register task definitions, run one-off tasks or keep services running on Fargate, and read each container's logs. Everything runs as Docker containers in Floci."
---

# ![](/icons/services/ecs.svg) Amazon ECS

Run containers the way they run on ECS. Register task definitions, run one-off tasks or keep services running on Fargate, and read each container's logs. Everything runs as Docker containers in Floci.

![Services of an ECS cluster and code to run a task](/images/ecs.png)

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
- **Containers** tab: last status, exit code, reason, image and overrides of each container. A running container has a `docker exec` command to copy, which opens a shell in it.
- **Logs** tab: the container's CloudWatch Logs events, with a container picker, **Auto refresh** and a link to open the stream in CloudWatch Logs.

### Task definitions

- List families, filtered by Active or Inactive status; find by family.
- **Create new task definition** from JSON (the input of `RegisterTaskDefinition`), starting from a template that runs on Floci as is (Fargate, a small public image, logs to CloudWatch Logs).
- Revisions page, newest first: **Create new revision** (prefilled from the newest one), **Deregister**, then **Delete** (only inactive revisions can be deleted).
- Revision page: overview (roles, network mode, CPU, memory), **Containers** tab (image, port mappings, command, environment variables, secrets, log settings) and **JSON** tab; **Run task** from the revision.
- Container secrets link to the Secrets Manager secret or Parameter Store parameter they read.

## Typical workflow

1. On **Task definitions**, choose **Create new task definition**. Edit the template's image and command, then choose **Create**.
2. On **Clusters**, choose **Create cluster**. Open it and choose **Run task**.
3. Pick the task definition, keep the default subnet and choose **Run task**.
4. The task page opens. Read the output on its **Logs** tab. To find the task later, open the cluster's **Tasks** tab and choose **Stopped**.
5. To keep it running, go back to the cluster's **Services** tab and choose **Create**.

## Works with

- [Amazon CloudWatch Logs](./logs.md): containers with the `awslogs` driver write there, and the task's Logs tab reads it.
- [AWS Secrets Manager](./secretsmanager.md): container secrets read from secrets.
- [AWS Systems Manager Parameter Store](./ssm.md): container secrets read from parameters.
- [Amazon EventBridge](./eventbridge.md): rules and schedules can run tasks.
- [AWS CloudFormation](./cloudformation.md): clusters, services and task definitions created by a stack link to it.

## MCP tools

<!--@include: ../guide/mcp.md#ecs-->

Not on by default: add `ecs` to `services`, or use `services=all`. See the [MCP guide](../guide/mcp.md).

## Limitations

- Tasks are real Docker containers, so an image is pulled the first time a task uses it. If the pull fails, the task stops with `TaskFailedToStart`, and the task page says why.
- When Floci restarts, it forgets running standalone tasks and every stopped task. Clusters, task definitions and services stay, and services start new tasks.
- Deleting a service stops its running tasks. You can't delete a cluster while it still has services or tasks.
- On update, Floci starts new tasks before it stops the old ones, so the running count takes a few seconds to settle.
- Floci keeps deleted revisions as **Delete in progress**.
- Floci creates a missing `awslogs-group` log group itself, where AWS would fail the task.
- Fargate task ports aren't published to your machine.
