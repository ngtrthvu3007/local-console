---
title: "Amazon RDS"
description: "Local Amazon RDS console for Floci. Run real PostgreSQL and MySQL databases in Floci. You can connect to them from your machine, from Lambda functions or from apps in the same Docker Compose."
---

# ![](/icons/services/rds.svg) Amazon RDS

Run real PostgreSQL and MySQL databases in Floci. You can connect to them from your machine, from Lambda functions or from apps in the same Docker Compose.

## Features

### Databases

- List databases with identifier, engine, status and size; filter by identifier.
- Create a database: engine (PostgreSQL or MySQL), DB identifier, master username, optional initial database name.
- Credentials: set a master password yourself, or let Floci generate it and store it in a Secrets Manager secret (`rds!db-…`), with a choice of KMS key for that secret.
- Storage encryption with a choice of KMS key.
- **Actions**: **Stop temporarily**, **Start**, **Reboot** and **Delete** (type `delete` to confirm; a managed master user secret is deleted too).
- Status refreshes on its own while a database changes state.
- Database page header: engine, status and a **Stack: X** link to the CloudFormation stack that made it.

### Connectivity & security tab

- Endpoint and port for Lambda functions and apps in Docker Compose.
- **From your machine** address (`localhost:<port>`) for local apps and database clients.
- Username, database name, and where to find the password (**Retrieve in Secrets Manager** for a managed secret).
- Copyable connection URLs for your machine and for Docker Compose / Lambda.
- **Connect** card with Node.js (`pg` / `mysql2`) and Python (`psycopg` / `pymysql`) code samples, using `DB_HOST` / `DB_PORT` to switch addresses.

### Configuration tab

- Engine and version, instance class, initial database, master username.
- Master credentials: self managed, or the secret ARN with **Manage in Secrets Manager**.
- Storage encryption key and secret encryption key (link to KMS).

### Logs & events tab

- Link to the database's CloudWatch Logs group (`/aws/rds/instance/<id>/error`), with a copy button.

## Typical workflow

1. On **Databases**, choose **Create database** and pick **PostgreSQL** or **MySQL**. Enter a DB identifier and password, then choose **Create database**.
2. Wait for **Available**, then open the **Connectivity & security** tab.
3. Copy the **URL from your machine** into your database client or your local app's settings.
4. For a Lambda function, set `DB_HOST` and `DB_PORT` to the **Endpoint** and **Port** shown on the same tab.

## Works with

- [AWS Secrets Manager](./secretsmanager): holds the master password when Floci manages it.
- [AWS KMS](./kms): encrypt storage and the master user secret with your own key.
- [AWS Lambda](./lambda): functions reach the database through its endpoint.
- [Amazon EC2](./ec2): apps inside an instance reach the database through its endpoint.
- [Amazon CloudWatch Logs](./logs): Floci writes the database's output to a log group.
- [AWS CloudFormation](./cloudformation): the database page links to the stack that created it.

## MCP tools

| Tool                  | What it does                                                                                       |
| --------------------- | -------------------------------------------------------------------------------------------------- |
| `rds_read_database`   | List databases, or get one with how to connect: from Lambda and containers, and from your machine. |
| `rds_create_database` | Create a PostgreSQL or MySQL database: Floci starts a real database container.                     |
| `rds_update_database` | Stop, start or reboot a database.                                                                  |
| `rds_delete_database` | Delete databases with their data and their master user secret.                                     |

See the [MCP guide](../guide/mcp).

## Limitations

- The endpoint Floci returns only works from Lambda and containers in the same Docker Compose. From your machine, use `localhost:<port>` (**From your machine**). If an app on your machine reads the host from a secret or parameter, override it the same way.
- Floci reports **Available** as soon as the container runs, but MySQL needs a few more seconds before it accepts logins, so give it a moment.
- The first database of each engine is slow to create because Floci downloads the image. If you're offline, the database ends up **Failed**.
- On AWS, a stopped database starts again on its own after 7 days; on Floci it stays stopped. Start it again from **Actions** when you need it.
- Deleting a database leaves its Docker volume (`floci-aws-rds-…`) behind. Remove it with `docker volume rm`.
- Floci accepts master passwords AWS rejects, so the create form checks the AWS rules itself.
- A database created by CloudFormation without `EngineVersion` has no engine version. Floci also ignores `ManageMasterUserPassword` there, so no `rds!` secret is created.
- After **Reset data**, the database containers keep running. Run `docker compose restart floci`, or a new database ends up **Failed** because port `7001` is still taken.
- On a PostgreSQL database created on Floci 2.6.0, the master user is a member of `rds_superuser`, not a superuser. That means `ALTER SYSTEM` isn't available (as on AWS), and you can't create extensions that need a superuser, such as `dblink`, `postgis` or `pg_stat_statements` (AWS allows them).
- Don't set `FLOCI_SERVICES_RDS_ENDPOINT_HOST=localhost` on Floci. If you do, Lambda functions can't reach the database.
