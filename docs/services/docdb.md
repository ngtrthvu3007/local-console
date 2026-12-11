---
title: "Amazon DocumentDB"
description: "Local Amazon DocumentDB console for Floci. Create MongoDB-compatible clusters that Floci runs as real MongoDB containers. You get connection strings for your apps and for MongoDB Compass or mongosh."
---

# ![](/icons/services/docdb.svg) Amazon DocumentDB

Create MongoDB-compatible clusters that Floci runs as real MongoDB containers. You get connection strings for your apps and for MongoDB Compass or mongosh.

## Features

### Clusters

- List clusters with status, instance count and endpoint; filter by name.
- Create a cluster: identifier, instance class, number of instances (1–16), master username and password.
- Delete one or more clusters (their instances are deleted first).
- Cluster page header: status, instance count and engine version.

### Connectivity tab

- Endpoint, reader endpoint, port and master username, ready to copy.
- Link to the cluster's CloudWatch Logs group (`/aws/docdb/cluster/<id>/audit`).
- Connection string for apps in Docker Compose or Lambda.
- A `docker run` (`socat`) command that forwards the cluster to `127.0.0.1`, plus the connection string for MongoDB Compass or mongosh.
- **Connect** card with Node.js (`mongodb`) and Python (`pymongo`) code samples that read the connection string from `DOCDB_URI`.

### Instances tab

- List instances with status, class and endpoint.
- **Add instance** with a suggested identifier and a choice of class.
- Delete instances (the cluster and its data stay).

## Typical workflow

1. On **Clusters**, choose **Create cluster** and enter an identifier, master username and password. Write the password down, since you'll need it to connect. Then choose **Create cluster**.
2. Open the **Connectivity** tab and copy the connection string under **From apps in Docker Compose or Lambda**, and fill in the password.
3. To browse data from your machine, run the forward command shown on the same tab. Then connect Compass or mongosh to the local connection string.

## Works with

- [AWS Lambda](./lambda): functions connect with the Docker Compose connection string.
- [Amazon CloudWatch Logs](./logs): each cluster links to its log group.

## MCP tools

| Tool                   | What it does                                                                                                        |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `docdb_read_cluster`   | List clusters, or get one with its instances and how to connect: from your app, and from your machine with `socat`. |
| `docdb_create_cluster` | Create a cluster: Floci starts a real MongoDB container.                                                            |
| `docdb_delete_cluster` | Delete clusters with their instances and data.                                                                      |

See the [MCP guide](../guide/mcp).

## Limitations

- Floci runs MongoDB 7.0, whatever engine version the cluster reports, and without TLS. Remove `tls=true` from connection strings you copy from AWS.
- Clusters have no port on your machine. Use the forward command on the **Connectivity** tab instead.
- A cluster created on Floci before 2.6.0 doesn't start again on 2.6.0, even though it still shows **Available**. Delete it and create it again. Clusters created on 2.6.0 keep running, with their data, when Floci restarts.
- On Floci, an instance is only a record. The cluster works without any instances.
- Deleting a cluster leaves its Docker volume (`floci-aws-docdb-…`) behind. Remove it with `docker volume rm`.
- The first cluster takes about 30 seconds while Floci downloads MongoDB, so give it a moment.
- Stop, start and reboot aren't supported, and a cluster in a CloudFormation stack is a stub. The console has no snapshot actions.
