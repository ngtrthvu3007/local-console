---
title: "Amazon DynamoDB"
description: "Local Amazon DynamoDB console for Floci. Create tables in Floci, browse and edit their items, and turn on TTL and streams so your Lambda functions can react when items change."
---

# ![](/icons/services/dynamodb.svg) Amazon DynamoDB

Create tables in Floci, browse and edit their items, and turn on TTL and streams so your Lambda functions can react when items change.

![Items of a DynamoDB table](/images/dynamodb.png)

## Features

### Tables

- List tables with partition key, sort key, index count and item count; filter by name.
- Create a table: name, partition key, optional sort key (String, Number or Binary), on-demand capacity.
- Add global secondary indexes when you create a table (every attribute is projected).
- Encryption at rest: owned by Amazon DynamoDB, AWS managed key (`aws/dynamodb`) or a customer managed KMS key.
- Delete one or more tables.
- Table page header: keys, item count, stream on/off, **Copy ARN**, and a **Stack: X** link to the CloudFormation stack that made it.

### Items

- **Scan** or **Query** the table or any GSI / LSI from the **Scan or query items** form.
- Query by partition key value, with an optional sort key condition (`=`, `<`, `<=`, `>`, `>=`, Begins with, Between) and **Sort descending**.
- Filters on any attribute: `=`, `≠`, `<`, `<=`, `>`, `>=`, Begins with, Contains, Between, Exists, Not exists; String, Number or Boolean values.
- Results load one page of 25 at a time as you go to the next page (pick another page size, and the columns to show, in the table preferences); **Find in loaded items** searches every attribute of the items loaded so far; a summary line shows what ran and how many items came back.
- Columns follow the attributes of the items on screen, keys first.
- **Create item**, **Edit**, **Duplicate** (copy with a new key) and **Delete** items in a JSON editor.
- Switch the editor between plain JSON and DynamoDB JSON; items with sets, binary values or very large numbers open in DynamoDB JSON.
- **Import** a `.json` file (up to 10 MB) in DynamoDB JSON or plain JSON; the format and table keys of every item are checked before anything is written, and items with an existing key are overwritten.
- **Export** every item of the table to a DynamoDB JSON file.
- **Delete all items** empties the table with Scan and BatchWriteItem; the table, its indexes, stream and TTL stay.

### Settings tab

- General information: keys, item count, created date, ARN, encryption key (links to KMS).
- **Connect** card with Node.js and Python code samples (put and get an item) for this table.
- Indexes table: name, type (GSI / LSI), keys and projection.
- **Time to Live (TTL)**: turn on or off and choose the Number attribute that holds the expiry time (Unix seconds).
- **Stream**: turn on or off and choose the data in each record (new and old images, new image, old image, keys only); the stream ARN is shown to copy.
- **Lambda triggers** for the stream: see the functions that read it, their state, batch size and starting position, and **Add trigger**.

## Typical workflow

1. On **Tables**, choose **Create table**, enter a name and partition key, then choose **Create table**.
2. On the **Items** tab, choose **Create item** (or **Import** a JSON file) to add test data.
3. Choose **Query**, enter a partition key value and choose **Run** to check what your app will read.
4. On the **Settings** tab, **Edit** the **Stream** to turn it on. Then choose **Add trigger** to run a Lambda function on every item change.

## Works with

- [AWS Lambda](./lambda.md): stream triggers run functions when items change.
- [AWS KMS](./kms.md): encrypt a table with a customer managed key.
- [AWS CloudFormation](./cloudformation.md): the table page links to the stack that created it.
- [AWS AppSync](./appsync.md): tables can back DynamoDB data sources.
- [AWS Step Functions](./stepfunctions.md): task states that use a table link to it.

## MCP tools

<!--@include: ../guide/mcp.md#dynamodb-->

`dynamodb_put_item` replaces the whole item, so attributes you leave out are removed. Unlike `dynamodb_delete_table`, `dynamodb_clear_table` keeps the table.

Floci delivers stream records to Lambda triggers (checked on Floci 2.6.0). After a `dynamodb_put_item`, a trigger added with `dynamodb_add_trigger` (default `LATEST`) runs your function in about 1–2 seconds. The first run can take minutes, because Floci downloads the runtime image first, and it fails if you're offline. After you turn the stream off, new item changes are not delivered.

See the [MCP guide](../guide/mcp.md).

## Limitations

- Floci deletes expired TTL items every 60 seconds. Until then, you can still read them.
- Changing the stream's record data turns the stream off and on again, so its ARN changes. Add its Lambda triggers again; the console warns you.
- The console only adds indexes when you create the table. To add one later, use `UpdateTable` from the CLI or IaC.
- Disabling a table's KMS key doesn't stop the table: Floci keeps the key but ignores its state.
