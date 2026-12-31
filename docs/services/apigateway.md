---
title: "Amazon API Gateway"
description: "Local Amazon API Gateway console for Floci. Put REST, HTTP and WebSocket APIs in front of your Lambda functions or HTTP backends on Floci. Call them from your machine or from containers in the compose."
---

# ![](/icons/services/apigateway.svg) Amazon API Gateway

Put REST, HTTP and WebSocket APIs in front of your Lambda functions or HTTP backends on Floci. Call them from your machine or from containers in the compose.

![REST API resource tree with a GET method and its Lambda integration](/images/apigateway.png)

## Features

### APIs

- List REST, HTTP and WebSocket APIs with type, ID and creation date; find by name.
- Create an API: HTTP (optionally sends every request to a Lambda function with a `$default` route and stage), REST, or WebSocket with a route selection expression.
- Edit name, description or route selection expression; delete an API.
- **Stack: X** link when CloudFormation created the API.

### Resources and methods (REST)

- Resource tree with every method.
- Create resources, including `{name}` path variables and greedy `{name+}`.
- Create, edit and delete methods (`ANY`, `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `HEAD`, `OPTIONS`) with a Lambda proxy or HTTP proxy integration.
- Authorization per method: none, AWS IAM or an authorizer.
- Method overview: integration, URI, authorizer, API key requirement.
- **Test** a method: path parameters, query string, headers and body; see status, latency, response body and headers, with a link to the Lambda function's logs. The method's authorizer runs: add the `Authorization` header it expects.
- Delete resources that have no child resources.

### Routes (HTTP and WebSocket)

- Create, edit and delete routes with integration and authorizer per route.
- HTTP routes: method and path, or the `$default` route; Lambda function or HTTP URL integration.
- WebSocket routes: `$connect`, `$disconnect`, `$default` or your own route keys, with a Lambda function integration.
- WebSocket routes can send the function's response back to the client.
- **Test** an HTTP route: choose its route key to open the test panel, with the same fields as a REST method. Pick a method for an `ANY` route; the `$default` route also takes a path. Requests go to the `$default` stage. The route's authorizer runs: add the `Authorization` header it expects.
- Choosing a Lambda function can grant API Gateway permission to invoke it, so the API shows on the function's **Triggers** tab.

### Authorizers

- Create, edit and delete authorizers.
- REST: Lambda (TOKEN or REQUEST) and Cognito user pools.
- HTTP: Lambda (REQUEST) and JWT.
- WebSocket: Lambda (REQUEST), attached to `$connect`.
- Identity source from headers, or from query string parameters on WebSocket APIs (a REST or HTTP authorizer that already reads the query string can still be edited); target links to the Lambda function or Cognito user pool.

### Stages

- List stages with invoke URLs from your machine and from a container in the compose.
- WebSocket stages show the WebSocket URL and the `@connections` URL.
- Create and delete stages.

## Typical workflow

1. Open **APIs** and choose **Create API**. Pick **REST** and give it a name.
2. On the **Resources** tab, choose **Create resource**, then **Create method** with a Lambda function.
3. On the **Stages** tab, choose **Create stage** and copy the invoke URL.
4. Select the method on the **Resources** tab and use its **Test** tab to send a request and see what comes back.

For an **HTTP** API, choose a Lambda function when you create it: the console adds the `$default` route and stage. Add routes on the **Routes** tab, and choose a route key to test it.

## Works with

- [AWS Lambda](./lambda.md): Lambda proxy integrations, WebSocket routes and Lambda authorizers.
- [Amazon Cognito](./cognito.md): Cognito user pool authorizers for REST APIs.
- [AWS CloudFormation](./cloudformation.md): **Stack: X** link for APIs a stack created.

## MCP tools

<!--@include: ../guide/mcp.md#apigateway-->

Not on by default: add `apigateway` to `services`, or use `services=all`. See the [MCP guide](../guide/mcp.md).

## Limitations

- `CreateApi` returns an `ApiEndpoint` on `*.execute-api.<region>.amazonaws.com`, but that address doesn't reach Floci. Call the local URL from the **Stages** tab instead: `http://localhost:4566/restapis/<apiId>/<stage>/_user_request_/<path>` (HTTP APIs use the `$default` stage). The `$default` stage also answers at `http://<apiId>.execute-api.localhost.floci.io:4566/<path>`, but that one needs public DNS.
- Floci serves the latest configuration on every stage, and deployments have no effect.
- Floci replies to a WebSocket client only when the route is set to send the function's response. Once that's on, you can't turn it off: delete the route and create it again. Floci also replies when the route has a route response selection expression but no route response (AWS doesn't).
- Path values reach your Lambda function as the caller encoded them, like AWS: `a b` arrives as `a%20b`. Floci before 2.8.0 decodes them.
- Deleting a resource in Floci leaves its children behind, so the console only deletes resources without children.
- Floci before 2.7.0 also accepts access tokens on a Cognito authorizer. AWS accepts only ID tokens unless the method has OAuth scopes.
- Floci blocks local Cognito issuers for JWT authorizers, so requests get 401. To test sign-in locally, use a Lambda or Cognito user pool authorizer on a REST API instead.
- Floci checks the request signature on AWS IAM methods, but not IAM policies. The **Test** tab sends unsigned requests.
- Floci doesn't check the Lambda invoke permission.
- API Gateway writes no logs in Floci.
