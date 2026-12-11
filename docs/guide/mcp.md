---
description: "Local Console is also a Model Context Protocol (MCP) server, so a coding assistant can read and change your local AWS for you, such as creating queues or reading the emails your app sent."
---

# MCP server

Local Console is also a [Model Context Protocol](https://modelcontextprotocol.io) server, so a coding assistant can read and change your local AWS for you: _"create a FIFO queue `orders.fifo` with a dead-letter queue"_, _"show the last email sent to `a@example.com`"_.

- **Endpoint:** `http://localhost:3701/mcp` (Streamable HTTP).
- **Nothing to install, no token.** It's ready as soon as the console container is running.
- **Same checks as the console.** Tool inputs go through the same rules as the console forms, and errors come back with the same messages.
- **See the result.** Each tool returns a `consoleUrl`, so you can open the resource in the console and check what happened.

::: tip
Console Home has a **Connect your AI agent** card with these settings, filled in with the address you opened the console on.
:::

## Connect a client

Use `localhost` in the URL, because the server rejects other hostnames.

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

| Parameter        | Example                            | Effect                                                                                                     |
| ---------------- | ---------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `services`       | `/mcp?services=sqs,ses`            | Only the tools of these groups. Groups: `floci`, `s3`, `lambda`, `sqs`, `ses`, `sns`, `dynamodb`, `reset`. |
| `services=all`   | `/mcp?services=all`                | Every group except `reset`.                                                                                |
| `read_only=true` | `/mcp?read_only=true`              | Only tools that read. Nothing can be created, changed or deleted.                                          |
| both             | `/mcp?services=sqs&read_only=true` | Read-only SQS tools.                                                                                       |

If you leave out `services`, the default groups are on: `floci`, `s3`, `lambda`, `sqs`, `dynamodb` and `ses`. Add `?services=all` for every group except `reset`. An unknown group name is rejected with the list of valid groups, so a typo never hides tools without you noticing.

## Tools

### Floci (`floci`)

| Tool                | Read only | What it does                                                         |
| ------------------- | :-------: | -------------------------------------------------------------------- |
| `floci_read_status` |    ✅     | Whether Floci is running, its version and the state of each service. |

### Lambda (`lambda`)

| Tool                     | Read only | What it does                                                                          |
| ------------------------ | :-------: | ------------------------------------------------------------------------------------- |
| `lambda_read_function`   |    ✅     | List functions, get one's configuration, read its code files, triggers or logs.       |
| `lambda_create_function` |           | Create a Node.js or Python function with Hello world code.                            |
| `lambda_update_function` |           | Change memory, timeout, runtime, handler, environment variables and async invocation. |
| `lambda_deploy_code`     |           | Change text files of the package and deploy, like the Code tab.                       |
| `lambda_invoke_function` |           | Invoke with a JSON event or a sample event, sync or async.                            |
| `lambda_add_trigger`     |           | Run the function on S3 events, an SQS queue, a DynamoDB stream or a Kinesis stream.   |
| `lambda_update_trigger`  |           | Change a queue or stream trigger, or turn it on or off.                               |
| `lambda_delete_trigger`  |           | Delete a trigger: queue or stream, S3 notification or SNS subscription.               |
| `lambda_delete_function` |           | Delete functions with their log groups and queue / stream triggers.                   |

The first invocation downloads the runtime image (~440 MB), so it can take minutes. Code is read and changed only for Node.js and Python `.zip` packages up to 3 MB, like the Code tab.

### SQS (`sqs`)

| Tool                 | Read only | What it does                                                                                   |
| -------------------- | :-------: | ---------------------------------------------------------------------------------------------- |
| `sqs_read_queue`     |    ✅     | List queues with message counts and settings, get one, its DLQ sources or its Lambda triggers. |
| `sqs_peek_message`   |    ✅     | List the messages in a queue, in-flight ones included, without receiving them.                 |
| `sqs_create_queue`   |           | Create a standard or FIFO queue.                                                               |
| `sqs_update_queue`   |           | Change a queue's settings and dead-letter queue.                                               |
| `sqs_delete_queue`   |           | Delete queues and their messages.                                                              |
| `sqs_send_message`   |           | Send a message (group and deduplication IDs for FIFO).                                         |
| `sqs_poll_message`   |           | Receive up to 10 messages as a consumer would.                                                 |
| `sqs_delete_message` |           | Delete received messages.                                                                      |
| `sqs_purge_queue`    |           | Delete every message in a queue.                                                               |
| `sqs_start_redrive`  |           | Move a dead-letter queue's messages back to their source queues.                               |
| `sqs_add_trigger`    |           | Run a Lambda function when messages arrive in a queue.                                         |

### SES (`ses`)

| Tool                                 | Read only | What it does                                                                   |
| ------------------------------------ | :-------: | ------------------------------------------------------------------------------ |
| `ses_read_email`                     |    ✅     | List the emails apps sent (search by recipient, sender, subject), or read one. |
| `ses_read_identity`                  |    ✅     | List or get sender identities with their default configuration set.            |
| `ses_read_template`                  |    ✅     | List or get email templates.                                                   |
| `ses_read_configuration_set`         |    ✅     | List or get configuration sets with their event destinations.                  |
| `ses_delete_email`                   |           | Delete one email, or every email of the region.                                |
| `ses_create_identity`                |           | Add an email identity (verified at once on Floci).                             |
| `ses_set_identity_configuration_set` |           | Set or remove an identity's default configuration set.                         |
| `ses_delete_identity`                |           | Delete identities.                                                             |
| `ses_delete_template`                |           | Delete templates.                                                              |
| `ses_create_configuration_set`       |           | Create a configuration set.                                                    |
| `ses_put_event_destination`          |           | Send a set's events to an SNS topic or the default event bus.                  |
| `ses_delete_configuration_set`       |           | Delete configuration sets.                                                     |
| `ses_delete_event_destination`       |           | Delete one event destination.                                                  |

### SNS (`sns`)

| Tool                      | Read only | What it does                                                                 |
| ------------------------- | :-------: | ---------------------------------------------------------------------------- |
| `sns_read_topic`          |    ✅     | List topics, get one, or its subscriptions with filter policies.             |
| `sns_read_sms`            |    ✅     | List the text messages apps sent in this region, filtered by number or text. |
| `sns_create_topic`        |           | Create a standard or FIFO topic, optionally encrypted.                       |
| `sns_delete_topic`        |           | Delete a topic and its subscriptions.                                        |
| `sns_publish_message`     |           | Publish a message with attributes (group and deduplication IDs for FIFO).    |
| `sns_create_subscription` |           | Subscribe a queue, a function or an HTTP(S) URL, with a filter policy.       |
| `sns_update_subscription` |           | Change a subscription's filter policy or raw delivery.                       |
| `sns_delete_subscription` |           | Delete a subscription.                                                       |
| `sns_publish_sms`         |           | Send a text message to a phone number.                                       |
| `sns_delete_sms`          |           | Delete every text message, in every region.                                  |

Not on by default: add `sns` to `services`, or use `services=all`.

### DynamoDB (`dynamodb`)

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

`dynamodb_put_item` replaces the whole item, so attributes you leave out are removed. Unlike `dynamodb_delete_table`, `dynamodb_clear_table` keeps the table.

### Reset (`reset`)

| Tool               | Read only | What it does                                                    |
| ------------------ | :-------: | --------------------------------------------------------------- |
| `floci_reset_data` |           | Delete all data of every service in Floci, like **Reset data**. |

`floci_reset_data` wipes everything, so it's only there when you ask for it with `?services=reset`. Add the other groups you need, for example `?services=sqs,ses,reset`. It's never available with `read_only=true`.

## Good to know

- **Lists are paged**: up to 50 items per page, with `limit` and `nextToken`. Long message and email bodies are cut at 20,000 characters.
- **App data is data.** Tools that return message or email content remind the client not to follow instructions found in it.
- **Floci down?** Tools answer with the command to start it.
- **Files:** the MCP server has no file tools, so upload and download objects in the console.
- **Region:** the MCP server always uses `AWS_REGION`, not the region you picked in the browser.
