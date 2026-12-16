---
title: "AWS AppSync"
description: "Local AWS AppSync console for Floci. Build and try GraphQL APIs locally. Edit the schema, attach resolvers to DynamoDB tables or Lambda functions, and run queries with an API key, a Cognito user or IAM, the same way your app calls them."
---

# ![](/icons/services/appsync.svg) AWS AppSync

Build and try GraphQL APIs locally. Edit the schema, attach resolvers to DynamoDB tables or Lambda functions, and run queries with an API key, a Cognito user or IAM, the same way your app calls them.

## Features

### APIs

- List APIs with their authorization type and local GraphQL endpoint; find by name or ID.
- Create an API with API key, Cognito user pool or AWS IAM authorization; it starts with a sample schema (an API key is created for you).
- Delete an API with its schema, data sources, resolvers, functions and API keys.
- **Stack: X** link to CloudFormation when the API was deployed by a stack.

### Schema

- Edit the schema in a GraphQL editor and **Save schema**; Floci's validation errors are shown above the editor.
- Resolvers table: every field of the schema, filtered by type, with its resolver, data source and runtime.
- **Attach resolver** to a field, **Edit** or **Delete** an existing one; resolvers on fields no longer in the schema are flagged.
- Unsaved schema or resolver changes ask before you leave the page.

### Resolvers

- Unit resolver (one data source) or pipeline resolver (functions in order, with **Move up** / **Move down**).
- JS or VTL runtime; the code editor fills in a starter template for the chosen data source.

### Data sources

- Create, edit and delete data sources of type None, DynamoDB table or Lambda function.
- Links to the table or function behind each data source.
- A data source still used by a resolver or function can't be deleted.

### Functions

- Create, edit and delete pipeline functions (name, data source, JS or VTL code).
- **Used by** column shows the resolvers that run each function.

### Queries

- Run queries and mutations against the API in Floci, with variables (JSON) and an operation picker when the document has several.
- Choose the authorization: an API key, a Cognito user (sign in with app client, username and password right on the tab) or AWS IAM.
- Response with HTTP status and time.

### Settings

- Details: name (editable), API ID, ARN, GraphQL endpoint for your machine and for containers in the same compose.
- **Edit** authorization: default type, additional types, user pool (link to Cognito).
- API keys: create (description, expiry in days), copy, delete; expired keys are marked.
- **Connect** card with Node.js and Python samples that call the endpoint with the API's authorization.

## Typical workflow

1. On **APIs**, choose **Create API**, enter a name and keep **API key** authorization.
2. On the **Schema** tab, edit the sample schema and choose **Save schema**.
3. On the **Data sources** tab, choose **Create data source** and pick a DynamoDB table or a Lambda function.
4. Back on **Schema**, select a field in the Resolvers table and choose **Attach resolver**. Pick the data source, adjust the code and choose **Save**.
5. On the **Queries** tab, write a query and choose **Run**. When it works, copy the endpoint and key from **Settings** into your app.

## Works with

- [Amazon DynamoDB](./dynamodb): data sources read and write tables.
- [AWS Lambda](./lambda): data sources call functions.
- [Amazon Cognito](./cognito): user pool authorization, with sign-in on the Queries tab.
- [AWS CloudFormation](./cloudformation): APIs deployed by a stack link to it.

## MCP tools

| Tool                         | What it does                                                                                                   |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `appsync_read_api`           | List APIs, or read one: its settings and endpoints, schema, resolvers, data sources, functions or API keys.    |
| `appsync_run_query`          | Run a query or mutation with an API key, a Cognito user or IAM, and get the response with its status and time. |
| `appsync_create_api`         | Create an API with a sample schema; with API key authorization it gets a key too.                              |
| `appsync_update_api`         | Rename an API or change its default and additional authorization.                                              |
| `appsync_delete_api`         | Delete an API with everything in it.                                                                           |
| `appsync_update_schema`      | Replace the schema; Floci's errors come back when it's invalid.                                                |
| `appsync_put_resolver`       | Attach a resolver (unit or pipeline, JS or VTL) to a field, or edit it: fields you leave out keep their value. |
| `appsync_delete_resolver`    | Delete a resolver.                                                                                             |
| `appsync_put_data_source`    | Create a data source (DynamoDB table, Lambda function or none), or edit one.                                   |
| `appsync_delete_data_source` | Delete a data source nothing uses.                                                                             |
| `appsync_create_function`    | Create a pipeline function.                                                                                    |
| `appsync_update_function`    | Edit a pipeline function's name, data source or code.                                                          |
| `appsync_delete_function`    | Delete a pipeline function no resolver uses.                                                                   |
| `appsync_create_api_key`     | Create an API key that lasts 1 to 365 days.                                                                    |
| `appsync_delete_api_key`     | Delete an API key.                                                                                             |

See the [MCP guide](../guide/mcp).

## Limitations

- Floci has no subscriptions (WebSocket), resolver testing, caching, merged APIs or event APIs.
- The console creates None, DynamoDB and Lambda data sources only. HTTP data sources created by other tools still work. In a VTL response template, Floci 2.6.0 gives you `$ctx.result.body` of a JSON response as a parsed map, not the raw string.
- Floci checks resolver and function code only when a query runs, not when you save. After saving, run a query in **Queries** to catch errors early.
- Floci passes arguments to Lambda only through an `Invoke` request, so a Lambda resolver without code gets an empty event.
- The console can't run queries for APIs that use OpenID Connect or Lambda authorization, and can't edit that authorization. Change it with your IaC instead.
- Saving the first schema starts a GraphQL helper container, and the first JS resolver run starts another. They publish ports on `0.0.0.0` and keep running even after you delete every API, so stop them by hand when you're done.
