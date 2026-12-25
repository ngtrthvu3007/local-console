---
title: "Amazon MQ"
description: "Local Amazon MQ console for Floci. Create RabbitMQ brokers in Floci, then manage queues, publish test messages and peek at what your app sent, all without opening the RabbitMQ management UI."
---

# ![](/icons/services/mq.svg) Amazon MQ

Create RabbitMQ brokers in Floci, then manage queues, publish test messages and peek at what your app sent, all without opening the RabbitMQ management UI.

![Queues of a RabbitMQ broker](/images/mq.png)

## Features

### Brokers

- List brokers with engine and created date; filter by name.
- Create a broker: name, username and password (RabbitMQ, single instance).
- **Reboot** a running broker.
- Delete one or more brokers (type `delete` to confirm).
- Status refreshes on its own while a broker is being created or rebooted.

### Queues tab

- **Sign in** with the broker user you created; the credentials are kept in this browser tab only, and **Sign out** clears them.
- List queues with type, durability and message count; filter by name; **Auto refresh** every 5 seconds (RabbitMQ itself updates message counts about every 5 seconds).
- **Create queue** (durable or transient).
- **Publish message** to any exchange with a routing key and payload; the console tells you if the message wasn't routed to any queue. Messages are persistent: in a durable queue, they're still there after Floci restarts.
- **Peek messages** (1–50): see payload (JSON formatted), routing key, exchange and properties; messages stay in the queue.
- **Purge** a queue (type `delete` to confirm) and delete queues.

### Exchanges tab

- List exchanges with type and durability (read-only).

### Details tab

- Connect: AMQP endpoint and management console URL for apps in the same Docker Compose, and the port range to use from your machine.
- Node.js (`amqplib`) and Python (`pika`) code samples that read `AMQP_URL`.
- General: engine and version, state, deployment mode, instance type, created date, broker ID, ARN and a link to the CloudWatch Logs group.

## Typical workflow

1. On **Brokers**, choose **Create broker** and enter a name, username and password. Keep the password: you need it to sign in. Then choose **Create broker**.
2. When the broker is running, open it and **Sign in** on the **Queues** tab with that user.
3. Start your app so it declares its queues, or choose **Create queue**.
4. Choose **Publish message** to send a test payload, then **Peek messages** to check what's waiting in a queue.

## Works with

- [Amazon CloudWatch Logs](./logs.md): each broker links to its general log group.

## MCP tools

<!--@include: ../guide/mcp.md#mq-->

Not on by default: add `mq` to `services`, or use `services=all`. See the [MCP guide](../guide/mcp.md).

## Limitations

- In a quorum queue, RabbitMQ counts each peek as a delivery. If your app set a delivery limit (`x-delivery-limit`), peeking past it drops the message or sends it to the dead-letter exchange.
- **Reboot** reports success, but Floci doesn't restart the broker.
- The endpoints Floci returns only work from containers in the same Docker Compose. From your machine, use `localhost` on a port in 5672–5699 (management 15672–15699). Run `docker ps` to see each broker's port.
- Floci 2.6.0 publishes the RabbitMQ ports on all interfaces (`0.0.0.0`), so other machines on your network can reach the broker. Use Floci 2.7.0: it binds them to the same address as Floci's port `4566`, `127.0.0.1` in the compose file.
- Neither AWS nor Floci gives back the broker user's password, so you sign in once per browser tab.
- The first broker is slow to create because Floci downloads RabbitMQ, and it fails if you're offline.
- Floci skips `AWS::AmazonMQ::Broker` in CloudFormation. The stack succeeds, but no broker is created.
- After **Reset data**, the broker containers keep running, so run `docker compose restart floci`.
