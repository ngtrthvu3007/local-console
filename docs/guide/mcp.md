---
description: "Let your coding assistant work with your local AWS. Local Console is also a Model Context Protocol (MCP) server, so it can create a queue or read the last email your app sent."
---

# MCP server

Let your coding assistant work with your local AWS. Local Console is also a [Model Context Protocol](https://modelcontextprotocol.io) server, so you can just ask: _"create a FIFO queue `orders.fifo` with a dead-letter queue"_, or _"show the last email sent to `a@example.com`"_.

- **Endpoint:** `http://localhost:3701/mcp` (Streamable HTTP).
- **Nothing to install, no token.** If the console is running, it's ready.
- **Same checks as the console.** Your assistant follows the same rules as the console forms. When something is wrong, the error says which input to fix.
- **See the result.** Almost every answer comes with a `consoleUrl`. Open it to check what happened.

::: tip
Console Home has a **Connect your AI agent** card with these settings, filled in with the address you opened the console on.
:::

## Connect a client

Use `localhost` (or `127.0.0.1`) in the URL. Other hostnames are turned away.

::: code-group

```bash [Claude Code]
claude mcp add --transport http local-console http://localhost:3701/mcp
```

```toml [Codex (~/.codex/config.toml)]
[mcp_servers.local-console]
url = "http://localhost:3701/mcp"
```

```json [Cursor (~/.cursor/mcp.json)]
{
  "mcpServers": {
    "local-console": { "url": "http://localhost:3701/mcp" }
  }
}
```

:::

Using another client (GitHub Copilot, Cline, Continue…)? Add an HTTP MCP server with the same URL.

## Query parameters

| Parameter        | Example                            | Effect                                                                                                                                                                                                                                                                                                                                         |
| ---------------- | ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `services`       | `/mcp?services=sqs,ses`            | Only the tools of these groups. Groups: `floci`, `s3`, `lambda`, `sqs`, `ses`, `sns`, `dynamodb`, `ssm`, `logs`, `stepfunctions`, `docdb`, `rds`, `kinesis`, `kms`, `cloudformation`, `secretsmanager`, `terraform`, `ec2`, `eventbridge`, `apigateway`, `cognito`, `ecs`, `elasticache`, `cloudfront`, `appsync`, `mq`, `s3vectors`, `reset`. |
| `services=all`   | `/mcp?services=all`                | Every group except `reset`.                                                                                                                                                                                                                                                                                                                    |
| `read_only=true` | `/mcp?read_only=true`              | Only tools that read. Nothing can be created, changed or deleted.                                                                                                                                                                                                                                                                              |
| both             | `/mcp?services=sqs&read_only=true` | Read-only SQS tools.                                                                                                                                                                                                                                                                                                                           |

Leave out `services` and you get the default groups: `floci`, `s3`, `lambda`, `sqs`, `dynamodb`, `ses` and `terraform`. Mistype a group name and you get an error with the valid ones. If your assistant calls a tool whose group is off, the answer says which group to add. When it connects, the server also tells it which groups are on, which are off, and how to turn them on.

## How much context the tools take

Your assistant reads every tool's description before it answers, so each group costs context. The default groups are 67 tools, about 16K tokens. `services=all` is 250 tools, about 58K. Turn on only the groups you need, for example `?services=sqs,lambda`.

| Group            | Tools |       About |
| ---------------- | ----: | ----------: |
| `floci`          |     1 | 0.1K tokens |
| `s3`             |    19 | 4.7K tokens |
| `lambda`         |     9 | 2.8K tokens |
| `sqs`            |    11 | 2.2K tokens |
| `ses`            |    15 | 2.6K tokens |
| `sns`            |    10 | 2.0K tokens |
| `dynamodb`       |    10 | 2.9K tokens |
| `ssm`            |     3 | 0.7K tokens |
| `logs`           |     8 | 1.5K tokens |
| `stepfunctions`  |     6 | 1.3K tokens |
| `docdb`          |     3 | 0.7K tokens |
| `rds`            |     4 | 1.1K tokens |
| `kinesis`        |     6 | 1.5K tokens |
| `kms`            |     7 | 1.5K tokens |
| `cloudformation` |     3 | 0.8K tokens |
| `secretsmanager` |     5 | 1.3K tokens |
| `terraform`      |     2 | 0.5K tokens |
| `ec2`            |     7 | 1.1K tokens |
| `eventbridge`    |    17 | 3.6K tokens |
| `apigateway`     |    17 | 4.4K tokens |
| `cognito`        |    23 | 6.1K tokens |
| `ecs`            |    14 | 3.1K tokens |
| `elasticache`    |     8 | 2.3K tokens |
| `cloudfront`     |     9 | 2.0K tokens |
| `appsync`        |    15 | 3.7K tokens |
| `mq`             |    11 | 2.2K tokens |
| `s3vectors`      |     7 | 1.3K tokens |
| `reset`          |     1 | 0.1K tokens |

Token counts are estimates. `reset` is not part of `all`: name it in `services` when you want it.

## What your assistant's answers mean

- **Done means done.** A tool only says it worked when the change is in Floci. If it doesn't know a field, or a setting would do nothing, you get an error and nothing changes. A name that's almost right gets a "Did you mean" with the close ones. `cloudformation_deploy_stack` waits up to 30 seconds. If the stack fails, it says which resources broke and why.
- **Call things by name.** Queues, topics, streams, buckets and state machines take a name or an ARN, and so do the targets of Lambda triggers, SNS subscriptions and EventBridge rules. They must exist in `AWS_REGION`. An ARN from another region never picks up a resource with the same name here.
- **Deleting a list:** what exists is deleted. The rest comes back in `failures`, with the reason. S3 objects are the exception, because S3 doesn't report a missing key.
- **Emptying the SES mailbox:** your assistant has to pass `all: true`. A typo in an ID won't wipe it.

## Tools

The name in brackets is the group. `floci`, `s3`, `lambda`, `sqs`, `dynamodb`, `ses` and `terraform` are on by default. For any other group, add its name to `services`, or use `services=all` (`reset` only comes when you name it).

Watch out for secrets: your assistant sees whatever a tool returns, and whatever you ask it to send. `read_only=true` only stops changes; read tools still return everything they read. Secret values (SSM SecureString, Secrets Manager secrets, Cognito client secrets) come only from the method that asks for them.

### Floci (`floci`)

| Tool                | Read only | What it does                                                                                   |
| ------------------- | :-------: | ---------------------------------------------------------------------------------------------- |
| `floci_read_status` |    ✅     | Whether Floci is running, its version, the region in use and the state behind each tool group. |

### S3 (`s3`)

<!-- #region s3 -->

| Tool                        | Read only | What it does                                                                                                                   |
| --------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `s3_read_bucket`            | ✅        | List buckets, or read one's settings, totals, policy, CORS, lifecycle and notification rules, or incomplete multipart uploads. |
| `s3_read_object`            | ✅        | List folders and objects (with versions), or read one object's metadata, tags or version history.                              |
| `s3_get_object`             | ✅        | Read an object's content: text as text, other files as base64.                                                                 |
| `s3_presign_object`         |           | Create a pre-signed GET or PUT URL for an object.                                                                              |
| `s3_put_object`             |           | Upload a small file, optionally encrypted with a KMS key.                                                                      |
| `s3_create_folder`          |           | Create a folder.                                                                                                               |
| `s3_delete_object`          |           | Delete objects, folders, or one version.                                                                                       |
| `s3_transfer_object`        |           | Copy, move or rename objects and folders.                                                                                      |
| `s3_update_object`          |           | Change an object's tags, Content-Type or metadata.                                                                             |
| `s3_restore_version`        |           | Make an old version the latest again.                                                                                          |
| `s3_create_bucket`          |           | Create a bucket with versioning, default encryption and tags.                                                                  |
| `s3_empty_bucket`           |           | Delete every object, version and delete marker in a bucket.                                                                    |
| `s3_delete_bucket`          |           | Delete a bucket. A bucket with objects needs `emptyFirst: true`.                                                               |
| `s3_update_bucket`          |           | Change versioning, CORS, tags, the bucket policy or EventBridge notifications.                                                 |
| `s3_create_notification`    |           | Send bucket events to a Lambda function, an SQS queue or an SNS topic.                                                         |
| `s3_delete_notification`    |           | Delete a notification rule.                                                                                                    |
| `s3_create_lifecycle_rule`  |           | Expire objects, delete old versions or abort old uploads after some days.                                                      |
| `s3_delete_lifecycle_rule`  |           | Delete a lifecycle rule.                                                                                                       |
| `s3_abort_multipart_upload` |           | Abort incomplete multipart uploads and delete their parts.                                                                     |

<!-- #endregion s3 -->

`s3_put_object` and `s3_get_object` move files up to 15,000 bytes; text is read up to 20,000 characters. Move bigger files in the console, or with a URL from `s3_presign_object`.

### S3 Vectors (`s3vectors`)

<!-- #region s3vectors -->

| Tool                      | Read only | What it does                                                                                         |
| ------------------------- | :-------: | ---------------------------------------------------------------------------------------------------- |
| `s3vectors_read_bucket`   |    ✅     | List vector buckets, or get one with its indexes.                                                    |
| `s3vectors_read_index`    |    ✅     | Get an index's settings, list its vectors with metadata, or find the vectors similar to one of them. |
| `s3vectors_create_bucket` |           | Create a vector bucket.                                                                              |
| `s3vectors_create_index`  |           | Create an index: dimension, distance metric, non-filterable metadata keys.                           |
| `s3vectors_delete_vector` |           | Delete vectors by key.                                                                               |
| `s3vectors_delete_bucket` |           | Delete an empty vector bucket.                                                                       |
| `s3vectors_delete_index`  |           | Delete an index with its vectors.                                                                    |

<!-- #endregion s3vectors -->

The numbers of a vector are never returned: they only cost context. Long metadata is cut, with `truncated`; ask for fewer vectors to read more of it.

### Lambda (`lambda`)

<!-- #region lambda -->

| Tool                     | Read only | What it does                                                                                                             |
| ------------------------ | :-------: | ------------------------------------------------------------------------------------------------------------------------ |
| `lambda_read_function`   |    ✅     | List functions, get one's configuration, read its code files, triggers (with filters and the `id` to edit them) or logs. |
| `lambda_create_function` |           | Create a Node.js or Python function with Hello world code.                                                               |
| `lambda_update_function` |           | Change memory, timeout, runtime, handler, environment variables and async invocation.                                    |
| `lambda_deploy_code`     |           | Change text files of the package and deploy, like the Code tab.                                                          |
| `lambda_invoke_function` |           | Invoke with a JSON event or a sample event, sync or async.                                                               |
| `lambda_add_trigger`     |           | Run the function on S3 events, an SQS queue, a DynamoDB stream or a Kinesis stream.                                      |
| `lambda_update_trigger`  |           | Change a queue or stream trigger, or turn it on or off. `filterPatterns` replaces all of its filters.                    |
| `lambda_delete_trigger`  |           | Delete a trigger: queue or stream, S3 notification, SNS subscription or an API Gateway permission whose route is gone.   |
| `lambda_delete_function` |           | Delete functions with their log groups and queue / stream triggers.                                                      |

<!-- #endregion lambda -->

The first run downloads the runtime image (Node.js is about 140 MB), so it can take minutes. Code is read and changed only for Node.js and Python `.zip` packages up to 3 MB, like the Code tab.

### SQS (`sqs`)

<!-- #region sqs -->

| Tool                 | Read only | What it does                                                                                                             |
| -------------------- | :-------: | ------------------------------------------------------------------------------------------------------------------------ |
| `sqs_read_queue`     |    ✅     | List queues with message counts and settings, get one, its DLQ sources, its Lambda triggers or the progress of redrives. |
| `sqs_peek_message`   |    ✅     | List the messages in a queue, in-flight ones included, without receiving them.                                           |
| `sqs_create_queue`   |           | Create a standard or FIFO queue. If the name is taken, the queue is left as it is and `existed` is true.                 |
| `sqs_update_queue`   |           | Change a queue's settings and dead-letter queue.                                                                         |
| `sqs_delete_queue`   |           | Delete queues and their messages.                                                                                        |
| `sqs_send_message`   |           | Send a message, with `attributes` or a `delay` (standard queues); group and deduplication IDs for FIFO.                  |
| `sqs_poll_message`   |           | Receive up to 10 messages as a consumer would.                                                                           |
| `sqs_delete_message` |           | Delete received messages.                                                                                                |
| `sqs_purge_queue`    |           | Delete every message in a queue.                                                                                         |
| `sqs_start_redrive`  |           | Move a dead-letter queue's messages back to their source queues. Follow it in `sqs_read_queue` with method `redrive`.    |
| `sqs_add_trigger`    |           | Run a Lambda function when messages arrive in a queue.                                                                   |

<!-- #endregion sqs -->

### SES (`ses`)

<!-- #region ses -->

| Tool                                 | Read only | What it does                                                                                                                |
| ------------------------------------ | :-------: | --------------------------------------------------------------------------------------------------------------------------- |
| `ses_read_email`                     |    ✅     | List the emails apps sent (search by recipient, sender, subject), or read one.                                              |
| `ses_read_identity`                  |    ✅     | List or get sender identities with their default configuration set.                                                         |
| `ses_read_template`                  |    ✅     | List or get email templates, or see one with its variables filled in.                                                       |
| `ses_read_configuration_set`         |    ✅     | List or get configuration sets with their event destinations.                                                               |
| `ses_send_email`                     |           | Send a test email: your own text or a template, to any address or to one that delivers, bounces or complains.               |
| `ses_delete_email`                   |           | Delete one email, or every email of the region.                                                                             |
| `ses_create_identity`                |           | Add an email identity (verified at once on Floci).                                                                          |
| `ses_set_identity_configuration_set` |           | Set or remove an identity's default configuration set.                                                                      |
| `ses_delete_identity`                |           | Delete identities.                                                                                                          |
| `ses_put_template`                   |           | Create a template, or edit one: fields you leave out keep their value.                                                      |
| `ses_delete_template`                |           | Delete templates.                                                                                                           |
| `ses_create_configuration_set`       |           | Create a configuration set.                                                                                                 |
| `ses_put_event_destination`          |           | Send a set's events to an SNS topic or the default event bus, or edit a destination: fields you leave out keep their value. |
| `ses_delete_configuration_set`       |           | Delete configuration sets.                                                                                                  |
| `ses_delete_event_destination`       |           | Delete one event destination.                                                                                               |

<!-- #endregion ses -->

### SNS (`sns`)

<!-- #region sns -->

| Tool                      | Read only | What it does                                                                                                           |
| ------------------------- | :-------: | ---------------------------------------------------------------------------------------------------------------------- |
| `sns_read_topic`          |    ✅     | List topics, get one, or its subscriptions with filter policies and DLQs.                                              |
| `sns_read_sms`            |    ✅     | List the text messages apps sent in this region, filtered by number or text.                                           |
| `sns_create_topic`        |           | Create a standard or FIFO topic, optionally encrypted. If the name is taken, the topic comes back with `existed` true. |
| `sns_delete_topic`        |           | Delete a topic and its subscriptions.                                                                                  |
| `sns_publish_message`     |           | Publish a message with attributes (a list or an object), with group and deduplication IDs for FIFO.                    |
| `sns_create_subscription` |           | Subscribe a queue, a function or an HTTP(S) URL, with a filter policy.                                                 |
| `sns_update_subscription` |           | Change a subscription's filter policy or raw delivery.                                                                 |
| `sns_delete_subscription` |           | Delete a subscription.                                                                                                 |
| `sns_publish_sms`         |           | Send a text message to a phone number.                                                                                 |
| `sns_delete_sms`          |           | Delete every text message, in every region.                                                                            |

<!-- #endregion sns -->

### DynamoDB (`dynamodb`)

<!-- #region dynamodb -->

| Tool                    | Read only | What it does                                                                   |
| ----------------------- | :-------: | ------------------------------------------------------------------------------ |
| `dynamodb_read_table`   |    ✅     | List tables, get one's description and TTL, or its stream's Lambda triggers.   |
| `dynamodb_read_item`    |    ✅     | Scan or query a table or index with filters, or get one item by key.           |
| `dynamodb_create_table` |           | Create an on-demand table, with optional GSIs and a choice of encryption key.  |
| `dynamodb_update_table` |           | Change a table's TTL and stream.                                               |
| `dynamodb_delete_table` |           | Delete a table with all its items.                                             |
| `dynamodb_put_item`     |           | Create an item, or replace the whole item with the same key.                   |
| `dynamodb_delete_item`  |           | Delete items by key.                                                           |
| `dynamodb_import_item`  |           | Write a list of items, checked first; items with an existing key are replaced. |
| `dynamodb_clear_table`  |           | Delete every item but keep the table, its indexes, stream and TTL.             |
| `dynamodb_add_trigger`  |           | Run a Lambda function on the item changes of a table's stream.                 |

<!-- #endregion dynamodb -->

`dynamodb_put_item` replaces the whole item, so any attribute you leave out is gone. `dynamodb_clear_table` deletes the items and keeps the table.

### SSM Parameter Store (`ssm`)

<!-- #region ssm -->

| Tool                   | Read only | What it does                                                                                                                                                         |
| ---------------------- | :-------: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ssm_read_parameter`   |    ✅     | List parameters, get one, read its versions, read everything under a path, or read one value decrypted. A SecureString shows `hasValue` until you ask for its value. |
| `ssm_put_parameter`    |           | Create a parameter, or update it: only the fields you send change, and each save adds a version.                                                                     |
| `ssm_delete_parameter` |           | Delete parameters and their version history.                                                                                                                         |

<!-- #endregion ssm -->

Method `value` returns `SecureString` values decrypted, so your assistant sees them.

### CloudWatch Logs (`logs`)

<!-- #region logs -->

| Tool                              | Read only | What it does                                                                                                                                                                       |
| --------------------------------- | :-------: | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `logs_read_log_group`             |    ✅     | List log groups, get one, or read its streams and subscription filters.                                                                                                            |
| `logs_read_event`                 |    ✅     | Read the events of a group by time range, text or JSON pattern and errors only, or the latest of a stream. A pattern with unquoted special characters comes back with a `warning`. |
| `logs_create_log_group`           |           | Create a log group with a retention.                                                                                                                                               |
| `logs_update_log_group`           |           | Change the retention of a group.                                                                                                                                                   |
| `logs_delete_log_group`           |           | Delete log groups with their streams and events.                                                                                                                                   |
| `logs_send_event`                 |           | Send one log event to a group, like **Send test event**.                                                                                                                           |
| `logs_put_subscription_filter`    |           | Create a subscription filter to a Lambda function or Kinesis stream, or change it: only the fields you send change.                                                                |
| `logs_delete_subscription_filter` |           | Delete subscription filters of a group.                                                                                                                                            |

<!-- #endregion logs -->

Reading a whole group reads its whole time range on every call, so narrow it with `rangeId` or `filterPattern`. Lowering the retention deletes older events for good once the group gets its next log.

### Step Functions (`stepfunctions`)

<!-- #region stepfunctions -->

| Tool                                 | Read only | What it does                                                                                                                                                                                                                                                                                 |
| ------------------------------------ | :-------: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `stepfunctions_read_state_machine`   |    ✅     | List state machines, or get one with its definition.                                                                                                                                                                                                                                         |
| `stepfunctions_read_execution`       |    ✅     | List executions, get one, read its steps in the order the console shows them, or open one step's input and output. Executions are named by ARN. From Floci 2.8.0, those of an Express state machine can't be listed, like on AWS: get one with the ARN from `stepfunctions_start_execution`. |
| `stepfunctions_put_state_machine`    |           | Create a state machine, or replace the definition of an existing one.                                                                                                                                                                                                                        |
| `stepfunctions_start_execution`      |           | Start an execution of an existing state machine, or start again with the same input as an earlier one.                                                                                                                                                                                       |
| `stepfunctions_stop_execution`       |           | Stop a running execution.                                                                                                                                                                                                                                                                    |
| `stepfunctions_delete_state_machine` |           | Delete a state machine. Its executions stay in Floci.                                                                                                                                                                                                                                        |

<!-- #endregion stepfunctions -->

Inputs are limited to 256 KB, as on AWS. Your assistant reads the input and output one step at a time, so a long run doesn't flood it.

### DocumentDB (`docdb`)

<!-- #region docdb -->

| Tool                   | Read only | What it does                                                                                                        |
| ---------------------- | :-------: | ------------------------------------------------------------------------------------------------------------------- |
| `docdb_read_cluster`   |    ✅     | List clusters, or get one with its instances and how to connect: from your app, and from your machine with `socat`. |
| `docdb_create_cluster` |           | Create a cluster: Floci starts a real MongoDB container.                                                            |
| `docdb_delete_cluster` |           | Delete clusters with their instances and data.                                                                      |

<!-- #endregion docdb -->

Your assistant sees the master password you send to `docdb_create_cluster`.

### RDS (`rds`)

<!-- #region rds -->

| Tool                  | Read only | What it does                                                                                       |
| --------------------- | :-------: | -------------------------------------------------------------------------------------------------- |
| `rds_read_database`   |    ✅     | List databases, or get one with how to connect: from Lambda and containers, and from your machine. |
| `rds_create_database` |           | Create a PostgreSQL or MySQL database: Floci starts a real database container.                     |
| `rds_update_database` |           | Stop, start or reboot a database.                                                                  |
| `rds_delete_database` |           | Delete databases with their data and their master user secret.                                     |

<!-- #endregion rds -->

No RDS tool returns the master password, but your assistant sees the one you send to `rds_create_database`. Better: use `credentials: secretsManager`. Your assistant then sees the password only if it reads the secret's value.

### Kinesis (`kinesis`)

<!-- #region kinesis -->

| Tool                    | Read only | What it does                                                            |
| ----------------------- | :-------: | ----------------------------------------------------------------------- |
| `kinesis_read_stream`   |    ✅     | List streams, or get one with its shards or its Lambda triggers.        |
| `kinesis_read_record`   |    ✅     | Read the records of a shard, like the Data viewer, page by page.        |
| `kinesis_create_stream` |           | Create an on-demand or provisioned stream.                              |
| `kinesis_put_record`    |           | Put a text or JSON record.                                              |
| `kinesis_add_trigger`   |           | Make a Lambda function run on the stream's records.                     |
| `kinesis_delete_stream` |           | Delete streams and name the ones whose Lambda triggers are left behind. |

<!-- #endregion kinesis -->

Your assistant sees the records it reads. Floci keeps the Lambda triggers of a deleted stream, so remove them with `lambda_delete_trigger`.

### KMS (`kms`)

<!-- #region kms -->

| Tool                      | Read only | What it does                                                                                                                                               |
| ------------------------- | :-------: | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kms_read_key`            |    ✅     | List keys (those pending deletion are only counted), get one with its policy (a key pending deletion too), or try it: encrypt, decrypt, sign, verify, MAC. |
| `kms_create_key`          |           | Create a symmetric, asymmetric or HMAC key, with an optional alias.                                                                                        |
| `kms_update_key`          |           | Change the description, or enable or disable the key.                                                                                                      |
| `kms_put_alias`           |           | Create an alias, or point an existing one to this key.                                                                                                     |
| `kms_cancel_key_deletion` |           | Cancel a scheduled deletion.                                                                                                                               |
| `kms_delete_alias`        |           | Delete aliases.                                                                                                                                            |
| `kms_delete_key`          |           | Schedule keys for deletion after 7 to 30 days.                                                                                                             |

<!-- #endregion kms -->

Your assistant sees the results of `kms_read_key`, including the plaintext key of `generate_data_key`. In Floci, other services can still use a key that's disabled or waiting to be deleted.

### CloudFormation (`cloudformation`)

<!-- #region cloudformation -->

| Tool                          | Read only | What it does                                                                                                                                          |
| ----------------------------- | :-------: | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cloudformation_read_stack`   |    ✅     | List stacks, get one with its outputs and the resources Floci stubbed, read its events, resources or template, or find which stack made a resource.   |
| `cloudformation_deploy_stack` |           | Create a stack, or update it from a whole new template (YAML or JSON). It refuses to take over a queue, topic, table or function that already exists. |
| `cloudformation_delete_stack` |           | Delete a stack with its resources and wait until it's gone.                                                                                           |

<!-- #endregion cloudformation -->

Templates go up to 20,000 characters: deploy bigger CDK or SAM apps with `cdk deploy` or `sam deploy`, then debug them here. Parameters can't be passed yet.

### Secrets Manager (`secretsmanager`)

<!-- #region secretsmanager -->

| Tool                           | Read only | What it does                                                                        |
| ------------------------------ | :-------: | ----------------------------------------------------------------------------------- |
| `secretsmanager_read_secret`   |    ✅     | List secrets, get one with its rotation settings, or read its value.                |
| `secretsmanager_create_secret` |           | Store a new key/value or plaintext secret.                                          |
| `secretsmanager_update_secret` |           | Change the description, the value or the rotation: only the fields you send change. |
| `secretsmanager_rotate_secret` |           | Rotate a secret now with its rotation function.                                     |
| `secretsmanager_delete_secret` |           | Schedule secrets for deletion after 7 to 30 days.                                   |

<!-- #endregion secretsmanager -->

Your assistant sees a secret's value only when it reads that value, not when it lists or gets secrets. Changing the value keeps the previous one as version `AWSPREVIOUS`, one version back only.

### Terraform & OpenTofu (`terraform`)

| Tool                     | Read only | What it does                                                                                                           |
| ------------------------ | :-------: | ---------------------------------------------------------------------------------------------------------------------- |
| `terraform_read_state`   |    ✅     | List the states in every bucket with their locks, get one with its lock ID, outputs and counts, or list its resources. |
| `terraform_force_unlock` |           | Remove the lock of a state, only when the lock ID still matches.                                                       |

On by default. It reads states kept in S3 with the `s3` backend, and the state key must end with `.tfstate`. Output values and attributes other than `id` and `region` are never returned. `terraform_force_unlock` checks the lock ID and keeps a lock that changed.

### EC2 (`ec2`)

<!-- #region ec2 -->

| Tool                     | Read only | What it does                                                                                                                   |
| ------------------------ | :-------: | ------------------------------------------------------------------------------------------------------------------------------ |
| `ec2_read_instance`      |    ✅     | List instances (filter by state), or get one with its decoded user data.                                                       |
| `ec2_read_image`         |    ✅     | List the AMIs Floci offers, with a warning when Floci may not run one.                                                         |
| `ec2_launch_instance`    |           | Launch one instance. Without `image` it uses Amazon Linux 2023; without `instanceType`, the smallest type that fits the image. |
| `ec2_start_instance`     |           | Start a stopped instance.                                                                                                      |
| `ec2_stop_instance`      |           | Stop a running instance. This takes about 30 seconds.                                                                          |
| `ec2_reboot_instance`    |           | Reboot a running instance.                                                                                                     |
| `ec2_terminate_instance` |           | Terminate an instance and its container for good.                                                                              |

<!-- #endregion ec2 -->

The tools return at once: read the instance again to see its new state. The first launch of an image downloads it, so give it about a minute. User data runs 40 to 80 seconds after the launch, and your assistant sees it when it gets an instance.

### EventBridge (`eventbridge`)

<!-- #region eventbridge -->

| Tool                                | Read only | What it does                                                                                                                                                                                                                               |
| ----------------------------------- | :-------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `eventbridge_read_bus`              |    ✅     | List the event buses with their ARN.                                                                                                                                                                                                       |
| `eventbridge_read_rule`             |    ✅     | List the rules of a bus, or get one with its pattern or schedule expression and its targets, with their input, dead-letter queue and retry attempts.                                                                                       |
| `eventbridge_read_schedule`         |    ✅     | List schedules (all groups when none is given), get one, or list the schedule groups.                                                                                                                                                      |
| `eventbridge_test_pattern`          |    ✅     | Check whether an event pattern matches a sample event. Nothing is saved.                                                                                                                                                                   |
| `eventbridge_create_bus`            |           | Create an event bus.                                                                                                                                                                                                                       |
| `eventbridge_delete_bus`            |           | Delete buses together with their rules and targets. The `default` bus can't be deleted.                                                                                                                                                    |
| `eventbridge_put_event`             |           | Send one event to a bus, by name or ARN.                                                                                                                                                                                                   |
| `eventbridge_put_rule`              |           | Create a rule, or edit it: fields you leave out stay as they are. Send an event pattern or a schedule expression.                                                                                                                          |
| `eventbridge_set_rule_state`        |           | Enable or disable rules.                                                                                                                                                                                                                   |
| `eventbridge_delete_rule`           |           | Delete rules together with their targets.                                                                                                                                                                                                  |
| `eventbridge_add_target`            |           | Add a target to a rule, by name or ARN, or change it: fields you leave out stay as they are. Set an input transformer, a dead-letter queue (standard SQS) and retry attempts. An ECS target needs an existing cluster and task definition. |
| `eventbridge_remove_target`         |           | Remove targets from a rule by id.                                                                                                                                                                                                          |
| `eventbridge_create_schedule_group` |           | Create a schedule group.                                                                                                                                                                                                                   |
| `eventbridge_delete_schedule_group` |           | Delete a group together with its schedules. The `default` group can't be deleted.                                                                                                                                                          |
| `eventbridge_put_schedule`          |           | Create a schedule, or edit it: fields you leave out stay as they are. Send a time, a rate or a cron expression. A one-time schedule deletes itself after it runs unless `deleteAfter` is false.                                            |
| `eventbridge_set_schedule_state`    |           | Enable or disable schedules.                                                                                                                                                                                                               |
| `eventbridge_delete_schedule`       |           | Delete schedules.                                                                                                                                                                                                                          |

<!-- #endregion eventbridge -->

Floci doesn't deliver schedules to log groups, and it ignores the flexible time window. Floci before 2.8.0 doesn't deliver them to Kinesis streams either. Floci before 2.7.0 never matches `anything-but` with `wildcard` in an event pattern, in `eventbridge_test_pattern` or in real routing.

### API Gateway (`apigateway`)

<!-- #region apigateway -->

| Tool                           | Read only | What it does                                                                                                                                                                                                  |
| ------------------------------ | :-------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apigateway_read_api`          |    ✅     | List APIs, get one, or list the resources with their methods, the routes, the authorizers or the stages with their invoke URLs.                                                                               |
| `apigateway_create_api`        |           | Create a REST, HTTP or WebSocket API.                                                                                                                                                                         |
| `apigateway_update_api`        |           | Change the name, description or route selection expression: fields you leave out stay as they are.                                                                                                            |
| `apigateway_delete_api`        |           | Delete an API with its resources, routes, authorizers and stages.                                                                                                                                             |
| `apigateway_create_resource`   |           | Create a resource of a REST API under a parent (the root by default).                                                                                                                                         |
| `apigateway_delete_resource`   |           | Delete a resource of a REST API that has no child resources.                                                                                                                                                  |
| `apigateway_put_method`        |           | Create a method of a REST API resource, or edit it: fields you leave out stay as they are.                                                                                                                    |
| `apigateway_delete_method`     |           | Delete a method of a REST API resource.                                                                                                                                                                       |
| `apigateway_create_route`      |           | Create a route of an HTTP or WebSocket API, with a Lambda or HTTP proxy integration.                                                                                                                          |
| `apigateway_update_route`      |           | Edit a route: fields you leave out stay as they are, the integration included.                                                                                                                                |
| `apigateway_delete_route`      |           | Delete a route, and its integration when no other route uses it.                                                                                                                                              |
| `apigateway_create_authorizer` |           | Create a Lambda, Cognito user pool or JWT authorizer, as the API type allows.                                                                                                                                 |
| `apigateway_update_authorizer` |           | Edit an authorizer. The type can't change.                                                                                                                                                                    |
| `apigateway_delete_authorizer` |           | Delete an authorizer that no method or route uses.                                                                                                                                                            |
| `apigateway_create_stage`      |           | Create a stage and get its invoke URLs.                                                                                                                                                                       |
| `apigateway_delete_stage`      |           | Delete a stage.                                                                                                                                                                                               |
| `apigateway_test_method`       |           | Call a method of a REST API through its first stage, or a route of an HTTP API (`route`: ID or key; `path` for the `$default` route) through `$default`, and get the response. It calls the real integration. |

<!-- #endregion apigateway -->

Floci doesn't check the Lambda invoke permission, so granting it only shows the API in Lambda › Triggers. Deployments have no effect: every stage serves the latest configuration. `apigateway_test_method` works on REST and HTTP APIs, not WebSocket, and a method with `AWS_IAM` called unsigned answers 403. A JWT authorizer with a local Cognito issuer answers 401.

### Reset (`reset`)

| Tool               | Read only | What it does                                                    |
| ------------------ | :-------: | --------------------------------------------------------------- |
| `floci_reset_data` |           | Delete all data of every service in Floci, like **Reset data**. |

`floci_reset_data` wipes everything, so it's only there when you ask for it with `?services=reset`. Add the other groups you need, for example `?services=sqs,ses,reset`. It's never available with `read_only=true`.

### Cognito (`cognito`)

<!-- #region cognito -->

| Tool                               | Read only | What it does                                                                                                                                                                                                                                 |
| ---------------------------------- | :-------: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cognito_read_user_pool`           |    ✅     | List user pools, or get one with its sign-in setting, issuer, JWKS URL, password policy, MFA, email, domain, Lambda triggers and custom attributes (name, type, mutable).                                                                    |
| `cognito_read_user`                |    ✅     | List users of a pool (filter by username, email or status), or get one with its attributes and groups.                                                                                                                                       |
| `cognito_read_group`               |    ✅     | List groups of a pool, or get one with its members.                                                                                                                                                                                          |
| `cognito_read_client`              |    ✅     | List app clients of a pool, or get one with sign-in flows, URLs, OAuth flows and scopes. Its secret comes only with method `secret`.                                                                                                         |
| `cognito_read_identity_provider`   |    ✅     | List identity providers of a pool, or get one with its client ID, URLs, scopes and attribute mapping. Its client secret comes only with method `secret`.                                                                                     |
| `cognito_create_user_pool`         |           | Create a user pool. Send only `name` for the usual pool, or `signInWith: email`. `customAttributes` takes names without `custom:`. `poolId` (in the server region) and `clientNamesAsIds` keep the same IDs after a data reset (Floci only). |
| `cognito_update_user_pool`         |           | Change Lambda triggers, the email sender or the hosted UI domain, or add `customAttributes`: what you leave out stays as it is. A name already taken when the update starts changes nothing.                                                 |
| `cognito_delete_user_pool`         |           | Delete user pools together with their users, groups and app clients.                                                                                                                                                                         |
| `cognito_create_user`              |           | Create a user with a temporary password or an invitation by email or SMS, and set attributes.                                                                                                                                                |
| `cognito_update_user`              |           | Change a user's attributes, password, confirmation or enabled state in one call.                                                                                                                                                             |
| `cognito_reset_user_password`      |           | Reset a user's password: the old one stops working.                                                                                                                                                                                          |
| `cognito_sign_out_user`            |           | Sign a user out everywhere.                                                                                                                                                                                                                  |
| `cognito_delete_user`              |           | Delete users from a pool.                                                                                                                                                                                                                    |
| `cognito_create_group`             |           | Create a group with an optional precedence.                                                                                                                                                                                                  |
| `cognito_delete_group`             |           | Delete groups. Their members stay in the pool.                                                                                                                                                                                               |
| `cognito_add_group_member`         |           | Add users to a group.                                                                                                                                                                                                                        |
| `cognito_remove_group_member`      |           | Remove users from a group. The users stay in the pool.                                                                                                                                                                                       |
| `cognito_create_client`            |           | Create an app client. Send only `name` for the usual public client.                                                                                                                                                                          |
| `cognito_update_client`            |           | Change an app client: fields you leave out keep their value.                                                                                                                                                                                 |
| `cognito_delete_client`            |           | Delete app clients.                                                                                                                                                                                                                          |
| `cognito_put_identity_provider`    |           | Create a Google or OIDC provider, or edit it: fields you leave out keep their value, but `mapping` replaces the whole set.                                                                                                                   |
| `cognito_delete_identity_provider` |           | Delete identity providers.                                                                                                                                                                                                                   |
| `cognito_sign_in_user`             |           | Sign a user in with a password and get the tokens, with the claims decoded. Answers a new-password challenge in a second call.                                                                                                               |

<!-- #endregion cognito -->

Your assistant sees every token, client secret and password you send or read here. On Floci before 2.7.0, `cognito_reset_user_password` doesn't email a code ([#10657](https://github.com/floci-io/floci/issues/10657)). There is no forgot-password tool: set a new password with `cognito_update_user`. Hosted UI opens from an app client's page in the console, not from a tool.

### ECS (`ecs`)

<!-- #region ecs -->

| Tool                             | Read only | What it does                                                                                          |
| -------------------------------- | :-------: | ----------------------------------------------------------------------------------------------------- |
| `ecs_read_cluster`               |    ✅     | List clusters with their service and task counts, or get one.                                         |
| `ecs_read_service`               |    ✅     | List the services of a cluster, or get one with its network, deployments and events.                  |
| `ecs_read_task`                  |    ✅     | List running or stopped tasks, get one with its overrides and Docker container IDs, or read its logs. |
| `ecs_read_task_definition`       |    ✅     | List families, the revisions of a family, or get one revision as JSON you can register again.         |
| `ecs_create_cluster`             |           | Create a cluster. If the name is taken, the cluster is left as it is and `existed` is true.           |
| `ecs_delete_cluster`             |           | Delete clusters without services or tasks.                                                            |
| `ecs_create_service`             |           | Create a Fargate service from a task definition revision.                                             |
| `ecs_update_service`             |           | Change a service's desired count and / or revision.                                                   |
| `ecs_delete_service`             |           | Delete services and stop their tasks.                                                                 |
| `ecs_run_task`                   |           | Run 1 to 10 tasks, with command or environment overrides per container.                               |
| `ecs_stop_task`                  |           | Stop tasks.                                                                                           |
| `ecs_register_task_definition`   |           | Register a task definition revision from JSON.                                                        |
| `ecs_deregister_task_definition` |           | Deregister revisions.                                                                                 |
| `ecs_delete_task_definition`     |           | Delete deregistered revisions.                                                                        |

<!-- #endregion ecs -->

Tasks run on Fargate as Docker containers: without subnets and security groups, a task or service gets the default ones. `ecs_run_task` returns at once, so read the task again for its status and exit code. Floci doesn't keep tasks across restarts. Your assistant sees the environment values, overrides and logs it reads.

### ElastiCache (`elasticache`)

<!-- #region elasticache -->

| Tool                         | Read only | What it does                                                                                                                |
| ---------------------------- | :-------: | --------------------------------------------------------------------------------------------------------------------------- |
| `elasticache_read_cluster`   |    ✅     | List clusters, or get one with its nodes, connection strings and live server info.                                          |
| `elasticache_read_key`       |    ✅     | List keys by pattern and type, or get one with its value and TTL, a page at a time.                                         |
| `elasticache_create_cluster` |           | Create a Valkey or Redis OSS cluster: one node, cluster mode off, no password.                                              |
| `elasticache_delete_cluster` |           | Delete clusters with every key in them.                                                                                     |
| `elasticache_create_key`     |           | Create a string, hash, list, set or sorted set with its first value and an optional TTL.                                    |
| `elasticache_update_key`     |           | Edit a key's value (set, add or delete fields, elements and members) and its TTL. A missing key is an error, never created. |
| `elasticache_delete_key`     |           | Delete keys.                                                                                                                |
| `elasticache_flush_database` |           | Delete every key in database 0.                                                                                             |

<!-- #endregion elasticache -->

Your assistant sees the values it reads. Keys can't be read or changed in clusters with cluster mode on, AUTH or TLS, nor in Memcached clusters. On Floci before 2.7.0, a cache created again after a reset can get a new port, so read the cluster again for its connection string.

### CloudFront (`cloudfront`)

<!-- #region cloudfront -->

| Tool                             | Read only | What it does                                                                                                                       |
| -------------------------------- | :-------: | ---------------------------------------------------------------------------------------------------------------------------------- |
| `cloudfront_read_distribution`   |    ✅     | List distributions with their local URL, get one with its settings, error pages, origins and behaviors, or list its invalidations. |
| `cloudfront_create_distribution` |           | Create a distribution in front of a bucket, optionally for a single-page app, and get its local URL.                               |
| `cloudfront_update_distribution` |           | Change the description, default root object or single-page app setting, enable or disable.                                         |
| `cloudfront_delete_distribution` |           | Delete a disabled distribution.                                                                                                    |
| `cloudfront_put_origin`          |           | Create an origin (a bucket in Floci or a custom host), or edit one: fields you leave out keep their value.                         |
| `cloudfront_delete_origin`       |           | Delete an origin no behavior uses.                                                                                                 |
| `cloudfront_put_behavior`        |           | Send a path pattern to an origin: create a behavior, or edit, rename or move one up or down.                                       |
| `cloudfront_delete_behavior`     |           | Delete a behavior, except the default one.                                                                                         |
| `cloudfront_create_invalidation` |           | Invalidate paths, by default every file.                                                                                           |

<!-- #endregion cloudfront -->

Open a distribution at its local URL, not at the `*.cloudfront.net` domain; a disabled one answers 404 there. Floci doesn't cache and doesn't run CloudFront Functions or Lambda@Edge. An origin on your machine needs `FLOCI_SERVICES_CLOUDFRONT_ALLOWED_PRIVATE_ORIGIN_HOSTS` ([Configuration](./configuration.md#cloudfront-origins-on-your-machine)).

### AppSync (`appsync`)

<!-- #region appsync -->

| Tool                         | Read only | What it does                                                                                                   |
| ---------------------------- | :-------: | -------------------------------------------------------------------------------------------------------------- |
| `appsync_read_api`           |    ✅     | List APIs, or read one: its settings and endpoints, schema, resolvers, data sources, functions or API keys.    |
| `appsync_run_query`          |           | Run a query or mutation with an API key, a Cognito user or IAM, and get the response with its status and time. |
| `appsync_create_api`         |           | Create an API with a sample schema; with API key authorization it gets a key too.                              |
| `appsync_update_api`         |           | Rename an API or change its default and additional authorization.                                              |
| `appsync_delete_api`         |           | Delete an API with everything in it.                                                                           |
| `appsync_update_schema`      |           | Replace the schema. An invalid one, or one that drops a field with a resolver, is refused.                     |
| `appsync_put_resolver`       |           | Attach a resolver (unit or pipeline, JS or VTL) to a field, or edit it: fields you leave out keep their value. |
| `appsync_delete_resolver`    |           | Delete a resolver.                                                                                             |
| `appsync_put_data_source`    |           | Create a data source (DynamoDB table, Lambda function or none), or edit one.                                   |
| `appsync_delete_data_source` |           | Delete a data source nothing uses.                                                                             |
| `appsync_create_function`    |           | Create a pipeline function.                                                                                    |
| `appsync_update_function`    |           | Edit a pipeline function's name, data source or code.                                                          |
| `appsync_delete_function`    |           | Delete a pipeline function no resolver uses.                                                                   |
| `appsync_create_api_key`     |           | Create an API key that lasts 1 to 365 days.                                                                    |
| `appsync_delete_api_key`     |           | Delete an API key.                                                                                             |

<!-- #endregion appsync -->

`appsync_run_query` runs your real resolver code, so a query can change data too. Floci checks resolver and function code only when a query runs, so run one after you save. The helper containers Floci starts for schemas and JS code keep running after you delete an API. Your assistant sees API keys, and the password of a Cognito user you sign in with.

### Amazon MQ (`mq`)

<!-- #region mq -->

| Tool                 | Read only | What it does                                                                            |
| -------------------- | :-------: | --------------------------------------------------------------------------------------- |
| `mq_read_broker`     |    ✅     | List brokers, or get one with its addresses and how to reach them.                      |
| `mq_read_queue`      |    ✅     | List the queues of a broker with their type and message count.                          |
| `mq_read_exchange`   |    ✅     | List the exchanges you can publish to.                                                  |
| `mq_peek_message`    |           | Read up to 50 messages of a queue without taking them out; they are marked redelivered. |
| `mq_create_broker`   |           | Create a RabbitMQ broker with one user.                                                 |
| `mq_reboot_broker`   |           | Reboot a broker. Floci reports success but doesn't restart it.                          |
| `mq_delete_broker`   |           | Delete brokers with their queues and messages.                                          |
| `mq_create_queue`    |           | Create a durable or transient queue.                                                    |
| `mq_delete_queue`    |           | Delete queues with their messages.                                                      |
| `mq_purge_queue`     |           | Delete every message in a queue.                                                        |
| `mq_publish_message` |           | Publish a message to an exchange, with a warning when no queue got it.                  |

<!-- #endregion mq -->

The queue, exchange and message tools need the broker's username and password on every call, because neither AWS nor Floci returns the password and the MCP server keeps nothing. Your assistant sees both, so use a throwaway password. Messages you publish are persistent. RabbitMQ updates message counts about every 5 seconds. In a quorum queue each peek counts as a delivery, so past its delivery limit RabbitMQ drops or dead-letters the message.

## Good to know

- **Lists are paged**: up to 50 items per page, with `limit` and `nextToken`. Long message and email bodies are cut at 20,000 characters.
- **App data is just data.** Tools that return messages or emails remind your assistant not to follow instructions inside them.
- **Floci down?** Your assistant gets the command to start it.
- **Region:** the MCP server always uses `AWS_REGION`, not the region you picked in the browser.
- **Same names everywhere:** tools call a resource by what it is (`queue`, `function`, `bucket`, `topic`, `parameter`, `stack`…), and create tools do the same. Resources that get an ID when created (user pools, app clients, APIs, EC2 instances…) take `name` instead. Where the resource type is clear, a name or an ARN both work.
- **Readable results:** field names are camelCase (a few read tools still return AWS's own fields, such as `dynamodb_read_table` get), times are ISO 8601, empty fields are left out, and an ID comes back under the name the next tool asks for. If a bulk delete fails for some items, the error lists them and how many.

## Security

The MCP server has no token. It only answers on `localhost` and turns other websites away, so it's no less safe than Floci's own port 4566.

- Keep the confirmation prompt for every tool that isn't read-only. Don't let your client approve changes and deletes by itself.
- Terraform tools never return output values or attributes other than `id` and `region` of a state.
- Only need your assistant to look? Use `read_only=true`.
- Content that apps wrote (messages, emails, log lines, parameters, templates, EC2 user data) can hide instructions for your assistant. Tools that return it remind your assistant to treat it as data.
- When your assistant reads Lambda environment variables, SecureString parameters or EC2 user data, it sees the real values.
