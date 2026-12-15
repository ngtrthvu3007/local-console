---
title: "Amazon API Gateway"
description: "Local Amazon API Gateway console for Floci. Put REST, HTTP and WebSocket APIs in front of your Lambda functions or HTTP backends on Floci. You can call them from your machine or from containers in the compose."
---

# ![](/icons/services/apigateway.svg) Amazon API Gateway

Put REST, HTTP and WebSocket APIs in front of your Lambda functions or HTTP backends on Floci. You can call them from your machine or from containers in the compose.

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
- Choosing a Lambda function can grant API Gateway permission to invoke it, so the API shows on the function's **Triggers** tab.

### Authorizers

- Create, edit and delete authorizers.
- REST: Lambda (TOKEN or REQUEST) and Cognito user pools.
- HTTP: Lambda (REQUEST) and JWT.
- WebSocket: Lambda (REQUEST), attached to `$connect`.
- Identity source from headers or query string parameters; target links to the Lambda function or Cognito user pool.

### Stages

- List stages with invoke URLs from your machine and from a container in the compose.
- WebSocket stages show the WebSocket URL and the `@connections` URL.
- Create and delete stages.

## Typical workflow

1. Open **APIs** and choose **Create API**. Pick **REST** and give it a name.
2. On the **Resources** tab, choose **Create resource**, then **Create method** with a Lambda function.
3. On the **Stages** tab, choose **Create stage** and copy the invoke URL.
4. Select the method on the **Resources** tab and use its **Test** tab to send a request and see what comes back.

## Works with

- [AWS Lambda](./lambda): Lambda proxy integrations, WebSocket routes and Lambda authorizers.
- [Amazon Cognito](./cognito): Cognito user pool authorizers for REST APIs.
- [AWS CloudFormation](./cloudformation): **Stack: X** link for APIs a stack created.

## MCP tools

| Tool                           | What it does                                                                                                                    |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `apigateway_read_api`          | List APIs, get one, or list the resources with their methods, the routes, the authorizers or the stages with their invoke URLs. |
| `apigateway_create_api`        | Create a REST, HTTP or WebSocket API.                                                                                           |
| `apigateway_update_api`        | Change the name, description or route selection expression: fields you leave out stay as they are.                              |
| `apigateway_delete_api`        | Delete an API with its resources, routes, authorizers and stages.                                                               |
| `apigateway_create_resource`   | Create a resource of a REST API under a parent (the root by default).                                                           |
| `apigateway_delete_resource`   | Delete a resource of a REST API that has no child resources.                                                                    |
| `apigateway_put_method`        | Create a method of a REST API resource, or edit it: fields you leave out stay as they are.                                      |
| `apigateway_delete_method`     | Delete a method of a REST API resource.                                                                                         |
| `apigateway_create_route`      | Create a route of an HTTP or WebSocket API, with a Lambda or HTTP proxy integration.                                            |
| `apigateway_update_route`      | Edit a route: fields you leave out stay as they are, the integration included.                                                  |
| `apigateway_delete_route`      | Delete a route, and its integration when no other route uses it.                                                                |
| `apigateway_create_authorizer` | Create a Lambda, Cognito user pool or JWT authorizer, as the API type allows.                                                   |
| `apigateway_update_authorizer` | Edit an authorizer. The type can't change.                                                                                      |
| `apigateway_delete_authorizer` | Delete an authorizer that no method or route uses.                                                                              |
| `apigateway_create_stage`      | Create a stage and get its invoke URLs.                                                                                         |
| `apigateway_delete_stage`      | Delete a stage.                                                                                                                 |
| `apigateway_test_method`       | Call a method of a REST API through its first stage and get the response. It calls the real integration.                        |

See the [MCP guide](../guide/mcp).

## Limitations

- `CreateApi` returns an `ApiEndpoint` on `*.execute-api.<region>.amazonaws.com`, but that address doesn't reach Floci. Call the local URL from the **Stages** tab instead: `http://localhost:4566/restapis/<apiId>/<stage>/_user_request_/<path>` (HTTP APIs use the `$default` stage). The `$default` stage also answers at `http://<apiId>.execute-api.localhost.floci.io:4566/<path>`, but that one needs public DNS.
- Floci serves the latest configuration on every stage, and deployments have no effect.
- Floci replies to a WebSocket client only when the route is set to send the function's response. Once that's on, you can't turn it off: delete the route and create it again. Floci 2.6.0 also replies when the route has a route response selection expression but no route response (AWS doesn't).
- Floci leaves child resources behind when you delete a resource, so the console only lets you delete resources without children.
- Floci 2.6.0 also accepts access tokens on a Cognito authorizer. AWS accepts only ID tokens unless the method has OAuth scopes.
- Floci blocks local Cognito issuers for JWT authorizers, so requests get 401. To test sign-in locally, use a Lambda or Cognito user pool authorizer on a REST API instead.
- Floci checks the request signature on AWS IAM methods, but not IAM policies. The **Test** tab sends unsigned requests.
- Floci doesn't check the Lambda invoke permission.
- API Gateway writes no logs in Floci.
