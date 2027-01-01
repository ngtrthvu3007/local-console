---
description: "Something not working? Find the symptom below: each entry says why it happens and how to fix it. Commands assume the compose file from Getting started."
---

# Troubleshooting

Something not working? Find the symptom below: each entry says why it happens and how to fix it. Commands assume the compose file from [Getting started](./getting-started.md).

## Console and Floci

### Pages say "Floci isn't running"

**Why it happens:** the console can't reach Floci at `AWS_ENDPOINT_URL`. Either Floci is stopped or still starting, or the URL doesn't point at Floci from inside the console container.

**How to fix it:** start Floci and check what the console sees:

```bash
docker compose up -d floci
curl http://localhost:3701/api/health   # shows the endpoint it tries and the error
```

- `AWS_ENDPOINT_URL` is resolved **inside** the console container, so `http://localhost:4566` points at the console itself. Use the Floci service name or its network alias (`http://localhost.floci.io:4566` with the default compose file).
- With `docker run`, put both containers on the same Docker network (see [Run with `docker run`](./getting-started.md#run-with-docker-run)).

The page comes back on its own as soon as Floci answers.

### "Can't reach the console server", or `403 Forbidden`

In the browser, the page says "Can't reach the console server". An MCP client or `curl` gets `403 Forbidden`.

**Why it happens:** the console only answers requests addressed to `localhost`, `127.0.0.1` or `[::1]`, and rejects calls made from other websites.

**How to fix it:** open it as `http://localhost:3701`, not through a LAN IP, a custom hostname or a reverse proxy.

### `port is already allocated` on `3701` or `4566`

**Why it happens:** another process or container is already using the port (often a second Floci or LocalStack on `4566`).

**How to fix it:** stop the other one, or publish a different host port:

```yaml
console:
  ports: ["127.0.0.1:8080:3701"] # console at http://localhost:8080
floci:
  ports: ["127.0.0.1:4567:4566"] # then point your app at http://localhost:4567
```

If you move Floci's host port, also set `FLOCI_PUBLIC_URL: http://localhost:4567` on the console so **Connect your app** shows the right address ([Configuration](./configuration.md)).

### EC2 instances disappear when another Floci starts

**Why it happens:** when Floci starts, it removes the containers it thinks an earlier run of its own left behind: EC2 instances it has no record of, and old Lambda and ECS task containers. It knows its containers by its resource namespace and its port inside the container (`4566`), not by the host port. Say you run two Floci on the same Docker host without a namespace, like the console's and your app project's own. They look like the same owner, so one removes the other's containers.

**How to fix it:** set `FLOCI_DOCKER_RESOURCE_NAMESPACE` on one of them, or a different one on each:

```yaml
floci:
  environment:
    FLOCI_DOCKER_RESOURCE_NAMESPACE: console
```

The namespace is also part of the names of the containers and volumes Floci starts. Set it on a Floci that holds no data you want to keep: after the change, RDS databases, ElastiCache clusters and other container-backed resources come back without their data.

### Lists are empty, but my app created resources

**Why it happens:** the console shows one region at a time (`AWS_REGION`, default `ap-southeast-1`), and your app uses another one, or your app isn't talking to Floci at all (next entry).

**How to fix it:** most empty lists check the most used regions for the same resources and offer **Switch to &lt;region&gt;**. You can also pick a region from the region menu in the header. Only this browser remembers the choice, and **Reset to AWS_REGION** takes you back. To change the region for good, MCP server included, run the console in your app's region:

```bash
AWS_REGION=us-east-1 docker compose up -d
```

### My app's resources never show up

**Why it happens:** the app's AWS SDK still points at real AWS (or at nothing).

**How to fix it:** set the endpoint, test credentials and the same region as the console. Console Home › **Connect your app** has these ready to copy.

::: code-group

```bash [Environment]
AWS_ENDPOINT_URL=http://localhost:4566   # app in the same compose: http://localhost.floci.io:4566
AWS_ACCESS_KEY_ID=test
AWS_SECRET_ACCESS_KEY=test
AWS_REGION=ap-southeast-1
AWS_DEFAULT_REGION=ap-southeast-1
```

```js [Node.js (SDK v3)]
import { S3Client } from "@aws-sdk/client-s3";

// Reads AWS_ENDPOINT_URL, AWS_REGION and the credentials from the environment
const s3 = new S3Client({ forcePathStyle: true });
```

```python [Python (boto3)]
import boto3
from botocore.config import Config

# Reads AWS_ENDPOINT_URL, AWS_DEFAULT_REGION and the credentials from the environment
s3 = boto3.client("s3", config=Config(s3={"addressing_style": "path"}))
```

```bash [AWS CLI]
aws --endpoint-url http://localhost:4566 --region ap-southeast-1 sqs list-queues
```

:::

### My web app can't sign in to Cognito (CORS error)

The browser console shows a CORS error when a web app calls Floci directly, for example to sign in with AWS Amplify. **Test sign-in** in the console still works, because there the console's server calls Floci, not the browser.

**Why it happens:** by default, Floci doesn't allow calls from your app's origin, so the browser blocks them.

**How to fix it:** add the origin to Floci in your compose file. Separate several origins with commas:

```yaml
floci:
  environment:
    FLOCI_SECURITY_EXTRA_CORS_ALLOWED_ORIGINS: http://localhost:5173
```

Then run `docker compose up -d floci`. Use the exact address your browser shows, with the port: `http://localhost:5173` and `http://127.0.0.1:5173` are different origins.

### Queue URLs or Redis endpoints don't resolve (`ENOTFOUND localhost.floci.io`)

**Why it happens:** URLs Floci returns use `localhost.floci.io`, which public DNS resolves to `127.0.0.1`. If you're offline, or on a network that blocks DNS answers pointing at `127.0.0.1`, the name doesn't resolve.

**How to fix it:** add it to your hosts file:

```text
127.0.0.1 localhost.floci.io
```

CloudFront local URLs (`<id>.cloudfront.localhost.floci.io`) are wildcards and still need DNS.

### Floci gets slow or stops answering

**Why it happens:** RDS, DocumentDB, MQ, EC2, ECS and Lambda each run their own Docker containers. With several of them at once, the Docker VM can use about 6.5 GiB of memory.

**How to fix it:**

- Give Docker at least 8 GiB of memory (Docker Desktop › Settings › Resources).
- Delete the resources you no longer use. `docker ps --filter name=floci-` lists the containers Floci started, together with Floci itself.
- Don't run two Floci instances on a small VM.

### Home says "Not tested with Floci X yet"

**Why it happens:** you run a Floci newer than 2.8.0, or a build without a version number such as `nightly`. This release is tested with 2.8.0.

**How to fix it:** nothing, most things work. If something breaks, go back to 2.8.0 with `FLOCI_VERSION=2.8.0`. An older Floci may not read data a newer one saved, so [back up first](./upgrading-floci.md#back-up-your-data-first).

## Deploying and running code

### Deploy refuses a template: "… already exists outside this stack"

**Why it happens:** the template names a queue, topic, table or function you already have. Floci would add it to the stack, and delete it with its data if the stack fails or is deleted later. The console and `cloudformation_deploy_stack` refuse such a template.

**How to fix it:** give the resource another name in the template, or delete the existing one first if you don't need it.

### CDK deploy fails with `ECONNREFUSED …:443`

**Why it happens:** CDK Node custom resources (`autoDeleteObjects`, `BucketDeployment`, `AwsCustomResource`, `logRetention`) call Floci over HTTPS.

**How to fix it:** run Floci with TLS (URLs it returns then use `https://` with a self-signed certificate):

```bash
FLOCI_TLS_ENABLED=true docker compose up -d
```

### Lambda functions fail with `ECONNREFUSED 127.0.0.1:4566`

**Why it happens:** Floci was started with EC2 VPC networks on. Launching an EC2 instance attached Floci to a VPC network. After a Floci restart, Lambda containers run on that network, where `localhost.floci.io` doesn't reach Floci, so every SDK call from a function fails (secret rotation included).

**How to fix it:** keep `FLOCI_SERVICES_EC2_VPC_NETWORKS_ENABLED: "false"` on Floci. If Floci already started with VPC networks on, detach it and recreate it:

```bash
docker network ls | grep floci-aws-vpc
docker network disconnect <floci-aws-vpc-network> <floci-container>
docker compose up -d --force-recreate floci
```

### The first Lambda invoke, cache, broker or database is slow (or fails offline)

**Why it happens:** Floci starts real containers and pulls their images on first use: the Lambda runtime, Valkey (ElastiCache), RabbitMQ (Amazon MQ), PostgreSQL / MySQL (RDS), MongoDB (DocumentDB), and the image of each ECS task or EC2 AMI.

**How to fix it:** give the first pull time to finish (it needs internet). Later calls are fast. MySQL also needs a few seconds after **Available** before it accepts logins.

### My app on my machine can't connect to an RDS database

**Why it happens:** the endpoint Floci returns (also in `GetAtt Endpoint.Address`, SSM parameters and `rds!` secrets) is an address inside the Docker network.

**How to fix it:** from your machine connect to `localhost:<port>` (the database page shows it, and the **Connect** card's `DB_HOST` / `DB_PORT`). If your app reads the host from a secret or parameter, override it locally. Don't set `FLOCI_SERVICES_RDS_ENDPOINT_HOST=localhost` on Floci: Lambda then can't reach the database.

### EC2 instances show Running but don't respond after a restart

**Why it happens:** restarting Floci or Docker stops the instance containers, but Floci still reports them as running.

**How to fix it:** **Stop** the instance (about 30 seconds), then **Start** it. User data doesn't run again.

### A stack ends in `DELETE_FAILED`

**Why it happens:** a resource the stack made was deleted (or recreated) by hand, or a bucket in the stack still has objects.

**How to fix it:** empty the bucket, or recreate the missing resource with the same name, then delete the stack again. To avoid this, delete the stack rather than its resources by hand.

### A stack is `CREATE_COMPLETE` but a resource is missing

**Why it happens:** Floci stubs resource types it doesn't support: nothing is created for them.

**How to fix it:** look for the **Stubbed by Floci** badge on the stack page. Such a stack may not deploy the same way on AWS. See [Known limitations](./limitations.md#cloudformation-and-cdk).

## Data

### How do I reset all data?

- **Reset data** on Console Home wipes every service in every region, including the SES mailbox and SMS inbox. Then run `docker compose restart floci` to remove leftover DocumentDB and RabbitMQ containers. On Floci before 2.7.0, Redis and RDS containers are left too: until you restart, a new RDS database ends **Failed** because port `7001` is still taken, and a cache you create again can get a new port (6380…), so give your Redis client a timeout.
- To remove everything, Floci's stored data included, run `docker compose down -v`. With the AI service running, use `docker compose --profile ai down -v`.

## AI service

### Bedrock calls answer `Floci stub response`

**Why it happens:** the call reached Floci, not the [AI service](./ai.md). Floci has a Bedrock stub of its own, so you see no error.

**How to fix it:** point Bedrock at the AI service.

- **An app on your machine:** set `AWS_ENDPOINT_URL_BEDROCK_RUNTIME=http://localhost:3702`.
- **An app in Compose:** set `AWS_ENDPOINT_URL_BEDROCK_RUNTIME=http://ai:3702`.
- **A Lambda function in Floci:** add this line to the `.env` file next to `docker-compose.yml`, and create the file if it isn't there:

```sh
AI_LAMBDA_DOCKER_FLAGS=--env AWS_ENDPOINT_URL_BEDROCK_RUNTIME=http://ai:3702
```

With your own compose file, [check your data first](./ai.md#turn-it-on). Then start the AI service with the new setting:

```bash
docker compose --profile ai up -d
```

After a change in `.env` for Lambda, Floci is recreated. With the Getting started file your data stays, but standalone ECS tasks are lost.

Still `Floci stub response`?

- An endpoint set in your code (`endpoint` in JavaScript, `endpoint_url` in boto3) wins over the variable.
- SDK versions from before late 2023 don't read the variable. Set the endpoint in your code.
- For Lambda, `floci` also needs the `FLOCI_SERVICES_LAMBDA_DOCKER_FLAGS` line from [Add it to your compose file](./ai.md#add-it-to-your-compose-file).

### Port `3702` is already in use

**Why it happens:** another program on your machine holds the port. Docker usually stops with `port is already allocated` or `address already in use`. On colima there may be no error: `ai` shows `Up`, and your requests reach the other program. To check who answers:

```bash
curl http://localhost:3702/_ai/status
```

The AI service answers with its `version` and `mode`.

**How to fix it:** stop the other program, or publish another host port:

```yaml
services:
  ai:
    ports:
      - "127.0.0.1:3712:3702"
```

Change the `ports` line you have, don't add a second one. Then run `docker compose --profile ai up -d`, and use `http://localhost:3712` from your machine. Apps in Compose, Lambda functions and the console still use `http://ai:3702`. More in [Configuration › AI service](./configuration.md#ai-service).

## MCP

### `Unknown service group` error

**Why it happens:** the `services` query parameter has a name that isn't a tool group.

**How to fix it:** use the group names listed in the [MCP guide](./mcp.md#query-parameters), separated by commas: `http://localhost:3701/mcp?services=sqs,ses`. The error lists the valid groups.

### A tool `is in the … group, which this MCP URL doesn't turn on`

**Why it happens:** your assistant called a tool whose group isn't in `services`. Without `services`, only the [default groups](./mcp.md#query-parameters) are on.

**How to fix it:** add the group the error names to `services` in your client's MCP config, or use `?services=all`. `services` replaces the default groups, so list those you still need: `?services=floci,s3,lambda,sqs,dynamodb,ses,terraform,logs` adds `logs` to the defaults. Then reload the server in your client.

### Create, update or delete tools are missing

**Why it happens:** the URL has `read_only=true`, which keeps only the tools that read. A call to one of them answers that the tool `changes data, and this MCP URL has read_only=true`.

**How to fix it:** remove `read_only=true` from the URL in your client's MCP config, then reload the server in your client.

### `floci_reset_data` isn't available

**Why it happens:** the reset tool is left out unless you ask for it, and is never available in read-only mode.

**How to fix it:** add `reset` to the groups, for example `?services=floci,sqs,ses,reset`, without `read_only=true`.

### The client can't connect, or gets `403`

**Why it happens:** the console isn't running, or the URL uses a hostname other than `localhost`, `127.0.0.1` or `[::1]`.

**How to fix it:** start the console and use `http://localhost:3701/mcp`. See [MCP server](./mcp.md).
