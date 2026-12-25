---
title: "Amazon EC2"
description: "Local Amazon EC2 console for Floci. Launch instances that Floci runs as Docker containers, give them user data, and stop, start, reboot or terminate them. Handy to test a script or an app that expects an EC2 host."
---

# ![](/icons/services/ec2.svg) Amazon EC2

Launch instances that Floci runs as Docker containers, give them user data, and stop, start, reboot or terminate them. Handy to test a script or an app that expects an EC2 host.

![EC2 instances with their state](/images/ec2.png)

## Features

### Instances

- List instances with state, type and launch time, newest first; find by name or ID and filter by state.
- Launch an instance: name (saved as the `Name` tag), AMI from Floci's catalog (Amazon Linux 2023 preselected), instance type and user data. The instance types match the AMI: `t3` for x86_64, `t4g` for arm64.
- Warnings for AMIs that Floci doesn't run as named or may fail to start.
- **Actions** menu on the list and the instance page: **Stop instance**, **Start instance**, **Reboot instance**, **Terminate instance**; only actions valid for the current state are enabled.
- The page refreshes by itself while an instance is changing state.

### Instance page

- **Details** tab: instance ID, state, type, AMI, launch time, private IP, security groups; an explanation when an instance ended up Terminated on its own.
- **User data** tab: the script the instance was launched with.
- **Stack: X** link to CloudFormation when the instance was created by a stack.

## Typical workflow

1. On **Instances**, choose **Launch instance**.
2. Enter a name, keep the default AMI and type, and paste a shell script into **User data**.
3. Choose **Launch instance**. The instance page opens and you'll see **Pending**, then **Running**.
4. To see how your setup handles restarts, use **Actions** › **Stop instance** and **Start instance**. Choose **Terminate instance** when you're done.

## Works with

- [Amazon RDS](./rds.md): instances join the same network, so user data can reach a database at the endpoint shown on the RDS page.
- [AWS CloudFormation](./cloudformation.md): instances created by a stack link to it.

## MCP tools

<!--@include: ../guide/mcp.md#ec2-->

Not on by default: add `ec2` to `services`, or use `services=all`. See the [MCP guide](../guide/mcp.md).

## Limitations

- Instances are containers, not VMs. Floci limits each container's CPU and memory to its instance type.
- The first launch of an AMI pulls its image, which takes a minute.
- Floci doesn't run Windows. It starts the AMI as Amazon Linux 2023 instead. An arm64 AMI may fail to start on an Intel machine, and the Alpine image often fails to pull. In both cases the instance ends up **Terminated** without a reason.
- User data runs about 40–80 seconds after the instance starts, once Floci has tried to install SSH in the container. You'll find its output in `/var/log/cloud-init-output.log` inside the instance. It doesn't run again after you stop and start the instance.
- Stopping an instance takes about 30 seconds.
- After Floci restarts, your instances still show **Running**, but their containers have stopped. **Reboot** won't help: stop the instance and start it again.
- Floci 2.6.0 publishes each instance's SSH port on all interfaces (`0.0.0.0`, for example `0.0.0.0:2200->22`), so other machines on your network can reach it. Use Floci 2.7.0: it binds the port to the same address as Floci's port `4566`, `127.0.0.1` in the compose file.
- Keep `FLOCI_SERVICES_EC2_VPC_NETWORKS_ENABLED: "false"` on Floci. With VPC networks on, restarting Floci after a launch leaves Lambda functions unable to reach Floci (`ECONNREFUSED 127.0.0.1:4566`). See [Troubleshooting](../guide/troubleshooting.md#lambda-functions-fail-with-econnrefused-127-0-0-1-4566).
