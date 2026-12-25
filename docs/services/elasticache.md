---
title: "Amazon ElastiCache"
description: "Local Amazon ElastiCache console for Floci. Create Valkey / Redis OSS caches in Floci and copy their endpoints into your app. You can then browse and edit the keys your app writes."
---

# ![](/icons/services/elasticache.svg) Amazon ElastiCache

Create Valkey / Redis OSS caches in Floci and copy their endpoints into your app. You can then browse and edit the keys your app writes.

![Keys of a Valkey cluster with type and TTL](/images/elasticache.png)

## Features

### Clusters

- List clusters with engine, endpoint (copy from the row) and node count; filter by name.
- Create a cluster: name and engine label (Valkey or Redis OSS); one node, cluster mode off, no password.
- Delete one or more clusters (type `delete` to confirm).
- Status refreshes on its own while a cluster is being created or deleted.
- Cluster page header: engine, endpoint, key count, **Copy endpoint**, and a **Stack: X** link when a CloudFormation stack made it as an `AWS::ElastiCache::CacheCluster`.

### Keys tab

- Scan keys by pattern (for example `user:*`) and type. In a big database, **Load more** continues the scan.
- See each key's type and TTL.
- Open a key in a side panel to view its value:
  - String: edit and **Save** (binary or values over 1 MB are read-only).
  - Hash: add, edit and delete fields.
  - List: **Push** to the start or end, edit and delete elements.
  - Set: add and delete members.
  - Sorted set: add members with a score, edit scores, delete members.
- **Create key** of any of these types with its first value and an optional TTL.
- **Set TTL** (expire in N seconds, or no expiry) and **Delete** on the open key.
- Delete selected keys, or **Flush database** to delete every key in database 0.

### Details tab

- Connect: endpoint, port, `redis://` connection string, reader endpoint when different, and the address for containers in the same Docker Compose.
- Node.js (`ioredis`) and Python (`redis`) code samples that read `REDIS_URL`.
- Server: memory used, connected clients, key count, version and uptime, live from the cluster.
- General: engine, engine version, status, cluster mode, node type, created date, ARN and a link to the CloudWatch Logs group.
- Nodes table with ID, role and status.

## Typical workflow

1. On **Clusters**, choose **Create cluster**, enter a name, then choose **Create cluster**.
2. When the cluster is ready, open the **Details** tab and copy the **Connection string** into your app's settings.
3. Run your app. Then open the **Keys** tab and choose **Run** to see the keys it wrote.
4. Select a key to check its value. You can change it, or use **Set TTL** to test expiry.

## Works with

- [Amazon CloudWatch Logs](./logs.md): each cluster links to its engine log group.
- [AWS CloudFormation](./cloudformation.md): the page of an `AWS::ElastiCache::CacheCluster` links to the stack that created it.
- [AWS Lambda](./lambda.md): functions connect to the cluster endpoint.

## MCP tools

<!--@include: ../guide/mcp.md#elasticache-->

Not on by default: add `elasticache` to `services`, or use `services=all`. See the [MCP guide](../guide/mcp.md).

## Limitations

- Floci always runs Valkey 8, so the engine you choose is only a label.
- Floci clears the data in your clusters when it restarts.
- "Created" shows "—" because Floci doesn't return a creation time.
- Binary values inside hashes, lists, sets and sorted sets show as **Binary value**, and **Edit** and **Delete** are off for them: the console can't change bytes that aren't text.
- Key browsing isn't available for clusters with cluster mode on, or with AUTH or TLS. Memcached clusters aren't listed. You can't view stream keys and other types, but you can still set their TTL or delete them.
- The first cluster is slow to create because Floci downloads Valkey, and it fails if you're offline.
- On Floci before 2.7.0, the cache containers keep running after **Reset data**, so run `docker compose restart floci`. A cache you create again after a reset can get a new port (6380…) while the old one stays open. Give your Redis client a timeout so it doesn't hang.
