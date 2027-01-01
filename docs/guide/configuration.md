---
description: "Local Console needs only a few settings. This page lists the console's environment variables and explains why the Getting started compose file sets each Floci option."
---

# Configuration

Local Console needs only a few settings. This page lists the console's environment variables and explains why the [Getting started](./getting-started.md) compose file sets each Floci option.

## Console environment variables

Set these on the `console` container.

| Variable           | Default                 | What it does                                                                                                                                        |
| ------------------ | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AWS_ENDPOINT_URL` | `http://floci:4566`     | Where the console reaches Floci from inside Docker. Use `http://localhost.floci.io:4566` with the setup in [Getting started](./getting-started.md). |
| `AWS_REGION`       | `ap-southeast-1`        | The region the console starts in and the MCP server uses. Set it to your app's region. You can still switch to another one in the browser.          |
| `FLOCI_PUBLIC_URL` | `http://localhost:4566` | Floci's address as seen from your machine. Shown in **Connect your app** and used for links the browser opens (pre-signed URLs, hosted UI…).        |
| `AI_SERVICE_URL`   | `http://ai:3702`        | Where the console reaches the [AI service](./ai.md). Keep the `http://`: with just `ai:3702`, the console starts and every AI call gets a `502`.    |
| `PORT`             | `3701`                  | Port the console listens on inside the container.                                                                                                   |

That's all there is to configure: no accounts, no database. For health checks, use `GET /api/health`.

Changing the port? Publish it on `127.0.0.1` and keep opening the console through `localhost`:

```yaml
console:
  ports: ["127.0.0.1:8080:3701"]
```

## AI service

The [AI service](./ai.md) runs in its own container, `ai`, in the Compose profile `ai`, so it's off until you [turn it on](./ai.md#turn-it-on). It listens on port `3702`. It has no login, so keep that port published on `127.0.0.1`.

Port `3702` taken? Change the host port in your compose file:

```yaml
ai:
  ports: ["127.0.0.1:3712:3702"]
```

Apps on your machine then use `http://localhost:3712`. Apps in Compose, Lambda functions and the console still use `http://ai:3702`.

## Floci settings

The [Getting started](./getting-started.md#run-with-docker-compose) compose file sets these on the `floci` container. They're Floci's own options, and here's why each one is there.

| Setting                                            | Why                                                                                                                                                                                                  |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `FLOCI_SERVICES_UI_ENABLED: "false"`               | Turns off Floci's built-in UI; Local Console replaces it.                                                                                                                                            |
| `FLOCI_STORAGE_MODE: hybrid`                       | Keeps data across restarts (in the `floci-data` volume).                                                                                                                                             |
| `FLOCI_HOSTNAME: localhost.floci.io`               | Host in the URLs Floci returns (queue URLs, Redis endpoints…). It resolves to `127.0.0.1` on your machine, and the `localhost.floci.io` network alias makes it reach Floci inside Docker and Lambda. |
| `FLOCI_SERVICES_EC2_VPC_NETWORKS_ENABLED: "false"` | With VPC networks on, a Floci restart after launching an EC2 instance can leave Lambda functions unable to reach Floci (`ECONNREFUSED`).                                                             |
| `FLOCI_TLS_ENABLED`                                | Off by default. Turn it on to deploy CDK apps with Node custom resources (see [Known limitations](./limitations.md#cloudformation-and-cdk)).                                                         |
| `FLOCI_SERVICES_LAMBDA_DOCKER_FLAGS`               | Docker flags for every Lambda container. Empty unless you set `AI_LAMBDA_DOCKER_FLAGS`, for example in `.env`, to [point your functions at the AI service](./ai.md#lambda-function-in-floci).        |
| `/var/run/docker.sock` volume                      | Floci starts real containers for Lambda, ElastiCache, Amazon MQ, RDS, DocumentDB, EC2 and ECS.                                                                                                       |
| Ports `6379-6399`, `7001-7099`                     | Redis clusters and RDS databases for apps and clients on your machine.                                                                                                                               |
| `host.docker.internal:host-gateway`                | Lets Floci call apps on your machine (SNS HTTP subscriptions) on Linux.                                                                                                                              |

### CloudFront origins on your machine

Pointing a CloudFront custom origin at a private host, for example your API at `host.docker.internal`? It answers `502` until you allow that host on Floci:

```yaml
floci:
  environment:
    FLOCI_SERVICES_CLOUDFRONT_ALLOWED_PRIVATE_ORIGIN_HOSTS: host.docker.internal
```
