---
title: "Amazon ElastiCache"
description: "Local Amazon ElastiCache console for Floci. Create Valkey / Redis OSS caches in Floci, copy their endpoints into your app, and browse and edit the keys your app writes."
---

# ![](/icons/services/elasticache.svg) Amazon ElastiCache

Create Valkey / Redis OSS caches in Floci, copy their endpoints into your app, and browse and edit the keys your app writes.

## Features

### Clusters

- List clusters with engine, endpoint (copy from the row) and node count; filter by name
- Create a cluster: name and engine label (Valkey or Redis OSS); one node, cluster mode off, no password
- Delete one or more clusters (type the name to confirm)
- Status refreshes on its own while a cluster is being created or deleted
- Cluster page header: engine, endpoint, key count, **Copy endpoint**, and a "Stack: X" link to the CloudFormation stack that made it

### Keys tab

- Scan keys by pattern (for example `user:*`) and type, 50 at a time with **Load more**
- See each key's type and TTL
- Open a key in a side panel to view its value:
  - String: edit and **Save** (binary or values over 1 MB are read-only)
  - Hash: add, edit and delete fields
  - List: **Push** to the start or end, edit and delete elements
  - Set: add and delete members
  - Sorted set: add members with a score, edit scores, delete members
- **Create key** of any of these types with its first value and an optional TTL
- **Set TTL** (expire in N seconds, or no expiry) and **Delete** on the open key
- Delete selected keys, or **Flush database** to delete every key in database 0

### Details tab

- Connect: endpoint, port, `redis://` connection string, reader endpoint when different, and the address for containers in the same Docker Compose
- Node.js (`ioredis`) and Python (`redis`) code samples that read `REDIS_URL`
- Server: memory used, connected clients, key count, version and uptime, live from the cluster
- General: engine, engine version, status, cluster mode, node type, created date, ARN and a link to the CloudWatch Logs group
- Nodes table with ID, role and status

## Typical workflow

1. On **Clusters**, choose **Create cluster**, enter a name, then **Create cluster**.
2. When the cluster is ready, open the **Details** tab and copy the **Connection string** into your app's settings.
3. Run your app, then open the **Keys** tab and choose **Run** to see the keys it wrote.
4. Select a key to check its value, change it or **Set TTL** to test expiry.

## Works with

- [Amazon CloudWatch Logs](./logs): each cluster links to its engine log group
- [AWS CloudFormation](./cloudformation): the cluster page links to the stack that created it
- [AWS Lambda](./lambda): functions connect to the cluster endpoint

## Limitations

- Floci always runs Valkey 8: the engine you choose is a label only.
- Data in clusters is cleared when Floci restarts.
- "Created" and node status show "—" because Floci doesn't return them.
- Key browsing isn't available for clusters with cluster mode on, with AUTH or TLS, or for Memcached; stream keys and other types can't be viewed (you can still set their TTL or delete them).
- The first cluster is slow to create because Floci downloads Valkey; it fails offline.
- Floci stubs `AWS::ElastiCache::ReplicationGroup` in CloudFormation: the stack succeeds but no cluster is created.
- After **Reset data** the cache containers keep running; run `docker compose restart floci`.
