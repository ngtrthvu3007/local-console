---
title: "AWS AppSync"
description: "Local AWS AppSync console for Floci. Build and try GraphQL APIs locally. Edit the schema, attach resolvers to DynamoDB tables or Lambda functions, and run queries with an API key, a Cognito user or IAM, the same way your app calls them."
---

# ![](/icons/services/appsync.svg) AWS AppSync

Build and try GraphQL APIs locally. Edit the schema, attach resolvers to DynamoDB tables or Lambda functions, and run queries with an API key, a Cognito user or IAM, the same way your app calls them.

![GraphQL schema editor of an AppSync API](/images/appsync.png)

## Features

### APIs

- List APIs with their authorization type and local GraphQL endpoint; find by name or ID.
- Create an API with API key, Cognito user pool or AWS IAM authorization; it starts with a sample schema. With API key authorization, a key is created for you.
- Delete an API with its schema, data sources, resolvers, functions and API keys.
- **Stack: X** link to CloudFormation when the API was deployed by a stack.

### Schema

- Edit the schema in a GraphQL editor and **Save**; Floci's validation errors are shown above the editor.
- Resolvers table: every field of every object type (Query, Mutation and Subscription first). Each row shows the data source (or pipeline) and runtime; filter by type.
- **Attach resolver** to a field, **Edit** or **Delete** an existing one. Resolvers whose field was removed outside the console are flagged.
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
- **Edit** authorization: default type, additional types, user pool (link to Cognito). A Lambda authorizer shows with a link to its function.
- API keys: create (description, expiry in days), copy, delete; expired keys are marked.
- **Connect** card with Node.js and Python samples that call the endpoint. With an API key they're ready to run. For Cognito, add your ID token; for IAM, sign the request.

## Typical workflow

1. On **APIs**, choose **Create API**, enter a name and keep **API key** authorization.
2. On the **Schema** tab, edit the sample schema and choose **Save**.
3. On the **Data sources** tab, choose **Create data source** and pick a DynamoDB table or a Lambda function.
4. Back on **Schema**, select a field in the Resolvers table and choose **Attach resolver**. Pick the data source, adjust the code and choose **Save**.
5. On the **Queries** tab, write a query and choose **Run**. When it works, copy the endpoint and key from **Settings** into your app.

## Works with

- [Amazon DynamoDB](./dynamodb.md): data sources read and write tables.
- [AWS Lambda](./lambda.md): data sources call functions.
- [Amazon Cognito](./cognito.md): user pool authorization, with sign-in on the Queries tab.
- [AWS CloudFormation](./cloudformation.md): APIs deployed by a stack link to it.

## MCP tools

<!--@include: ../guide/mcp.md#appsync-->

Not on by default: add `appsync` to `services`, or use `services=all`. See the [MCP guide](../guide/mcp.md).

## Limitations

- Floci has no subscriptions (WebSocket), resolver testing, caching, merged APIs or event APIs.
- The console creates None, DynamoDB and Lambda data sources only. HTTP data sources created by other tools still work. In a VTL response template, Floci 2.6.0 gives you `$ctx.result.body` of a JSON response as a parsed map, not the raw string.
- Floci checks resolver and function code only when a query runs, not when you save. After you save, run a query in **Queries** to catch errors early.
- A Lambda resolver without code gets an empty event: Floci only passes arguments through an `Invoke` request.
- The console can't run queries for APIs that only use OpenID Connect or Lambda authorization. It also can't edit the authorization when one of those is the default. Change it with your IaC instead.
- Delete the resolvers of a field or type before you remove it from the schema; the console refuses to save otherwise. Resolvers left from a type removed outside the console can't be found again.
- Saving the first schema starts a GraphQL helper container, and the first JS resolver run starts another. They keep running after you delete every API. Floci 2.6.0 publishes their ports on all interfaces (`0.0.0.0`), so other machines on your network can reach them; Floci 2.7.0 keeps them on `127.0.0.1`. Stop them by hand when you're done.
