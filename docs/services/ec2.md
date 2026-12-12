---
title: "Amazon EC2"
description: "Local Amazon EC2 console for Floci. Launch instances that Floci runs as Docker containers, give them user data, and stop, start, reboot or terminate them. Handy when you want to test a script or an app that expects to run on an EC2 host."
---

# ![](/icons/services/ec2.svg) Amazon EC2

Launch instances that Floci runs as Docker containers, give them user data, and stop, start, reboot or terminate them. Handy when you want to test a script or an app that expects to run on an EC2 host.

## Features

### Instances

- List instances with state, type and launch time, newest first; find by name or ID and filter by state.
- Launch an instance: name (saved as the `Name` tag), AMI from Floci's catalog (Amazon Linux 2023 preselected), instance type and user data.
- Warnings for AMIs that Floci doesn't run as named or may fail to start.
- **Actions** menu on the list and the instance page: **Stop instance**, **Start instance**, **Reboot instance**, **Terminate instance**; only actions valid for the current state are enabled.
- The page refreshes by itself while an instance is changing state.

### Instance page

- **Details** tab: instance ID, state, type, AMI, launch time; an explanation when an instance ended up Terminated on its own.
- **User data** tab: the script the instance was launched with.
- **Stack: X** link to CloudFormation when the instance was created by a stack.

## Typical workflow

1. On **Instances**, choose **Launch instance**.
2. Enter a name, keep the default AMI and type, and paste a shell script into **User data**.
3. Choose **Launch instance**. The instance page opens and you'll see **Pending**, then **Running**.
4. To see how your setup handles restarts, use **Actions** › **Stop instance** and **Start instance**. Choose **Terminate instance** when you're done.

## Works with

- [Amazon RDS](./rds): instances join the same network, so user data can reach a database at the endpoint shown on the RDS page.
- [AWS CloudFormation](./cloudformation): instances created by a stack link to it.

## MCP tools

| Tool                     | What it does                                                             |
| ------------------------ | ------------------------------------------------------------------------ |
| `ec2_read_instance`      | List instances (filter by state), or get one with its decoded user data. |
| `ec2_read_image`         | List the AMIs Floci offers, with a warning when Floci may not run one.   |
| `ec2_launch_instance`    | Launch one instance. Without `image` it uses Amazon Linux 2023.          |
| `ec2_start_instance`     | Start a stopped instance.                                                |
| `ec2_stop_instance`      | Stop a running instance. This takes about 30 seconds.                    |
| `ec2_reboot_instance`    | Reboot a running instance.                                               |
| `ec2_terminate_instance` | Terminate an instance and its container for good.                        |

See the [MCP guide](../guide/mcp).

## Limitations

- Instances are containers, not VMs. Floci limits each container's CPU and memory to its instance type.
- The first launch of an AMI pulls its image, so give it a minute.
- Floci doesn't run Windows; it starts the AMI as Amazon Linux 2023 instead. An arm64 AMI may fail to start on an Intel machine, and the Alpine image often fails to pull. In both cases the instance ends up **Terminated** without a reason.
- User data runs about 40–80 seconds after the instance starts, once Floci has tried to install SSH in the container. You'll find its output in `/var/log/cloud-init-output.log` inside the instance. It doesn't run again after you stop and start the instance.
- Stopping an instance takes about 30 seconds.
- If you restart Floci, your instances keep showing **Running**, but their containers have actually stopped. **Reboot** won't help here: stop the instance and start it again.
- Floci publishes each instance's SSH port on all interfaces (`0.0.0.0`, for example `0.0.0.0:2200->22`), so other machines on your network can reach it.
- Keep `FLOCI_SERVICES_EC2_VPC_NETWORKS_ENABLED: "false"` on Floci. With VPC networks on, restarting Floci after a launch leaves Lambda functions unable to reach Floci (`ECONNREFUSED 127.0.0.1:4566`). See [Troubleshooting](../guide/troubleshooting#lambda-functions-fail-with-econnrefused-127-0-0-1-4566).
