---
description: "Local Console sits next to Floci in Docker. Your app talks to Floci as usual. Open the console in your browser to see what's in there, and change it if you need to."
---

# Getting started

Local Console sits next to [Floci](https://github.com/floci-io/floci) in Docker. Your app talks to Floci as usual. Open the console in your browser to see what's in there, and change it if you need to.

![Your app calls Floci on port 4566 with the AWS SDK. Your browser and MCP clients open Local Console on port 3701, which calls the same Floci. The AI service on port 3702 is optional: your app and Lambda functions in Floci call it for Amazon Bedrock, and Local Console reads its status.](/images/architecture.svg){.diagram}

The console keeps no data of its own. What you see is what your app sees.

## See it in action

<video src="/videos/demo.webm" autoplay loop muted playsinline controls style="width:100%;border-radius:8px"></video>

## Requirements

- [Docker](https://docs.docker.com/get-started/get-docker/) with Compose.
- Floci **2.6.0** or newer (tested with 2.8.0). To pick a version, see [Upgrading Floci](./upgrading-floci.md).

The image is `ghcr.io/ngtrthvu3007/local-console` and runs on `linux/amd64` and `linux/arm64`. Just trying it out? Use `latest`. Working in a team? Pin one of the [published version tags](https://github.com/ngtrthvu3007/local-console/pkgs/container/local-console) (for example `local-console:1.4`) so everyone runs the same console.

The optional [AI service](./ai.md) is a second image, `ghcr.io/ngtrthvu3007/local-console-ai`, for the same platforms. It starts at version `1.4`.

## Run with Docker Compose

Save this as `docker-compose.yml`:

```yaml
services:
  floci:
    image: floci/floci:${FLOCI_VERSION:-2.8.0}
    ports:
      - "127.0.0.1:4566:4566"
      - "127.0.0.1:6379-6399:6379-6399" # ElastiCache (Redis) for apps on your machine
      - "127.0.0.1:7001-7099:7001-7099" # RDS databases for apps and SQL clients on your machine
    environment:
      FLOCI_SERVICES_UI_ENABLED: "false"
      FLOCI_STORAGE_MODE: hybrid # keep data across restarts
      FLOCI_HOSTNAME: localhost.floci.io
      FLOCI_TLS_ENABLED: ${FLOCI_TLS_ENABLED:-false}
      FLOCI_SERVICES_EC2_VPC_NETWORKS_ENABLED: "false"
      FLOCI_SERVICES_LAMBDA_DOCKER_FLAGS: ${AI_LAMBDA_DOCKER_FLAGS:-}
    extra_hosts:
      - "host.docker.internal:host-gateway" # SNS HTTP subscriptions to apps on your machine (Linux)
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock # Lambda, Redis, RabbitMQ, database containers
      - floci-data:/app/data
    networks:
      default:
        aliases:
          - localhost.floci.io

  console:
    image: ghcr.io/ngtrthvu3007/local-console:latest
    ports:
      - "127.0.0.1:3701:3701"
    environment:
      AWS_ENDPOINT_URL: http://localhost.floci.io:4566
      AWS_REGION: ${AWS_REGION:-ap-southeast-1} # must match your app's region
    depends_on:
      - floci

  ai:
    image: ghcr.io/ngtrthvu3007/local-console-ai:latest
    profiles:
      - ai
    ports:
      - "127.0.0.1:3702:3702"

volumes:
  floci-data: # remove data with: docker compose down -v
```

Then start both:

```bash
docker compose up -d
```

- 🖥️ Console: **<http://localhost:3701>**
- 🔌 Floci (point your app here): `http://localhost:4566`

The `ai` service is for apps that call Amazon Bedrock, and it's off by default. To start it, see [AI on your machine](./ai.md#turn-it-on).

Curious why each Floci setting is there? See [Configuration › Floci settings](./configuration.md#floci-settings).

## Run with `docker run`

Not using Compose? This gives you the same setup. Both containers share a network, and the `localhost.floci.io` alias makes the URLs Floci returns work inside it too:

```bash
docker network create local-aws
docker volume create floci-data

docker run -d --name floci --network local-aws --network-alias localhost.floci.io \
  -p 127.0.0.1:4566:4566 -p 127.0.0.1:6379-6399:6379-6399 -p 127.0.0.1:7001-7099:7001-7099 \
  -e FLOCI_SERVICES_UI_ENABLED=false -e FLOCI_STORAGE_MODE=hybrid \
  -e FLOCI_HOSTNAME=localhost.floci.io -e FLOCI_SERVICES_EC2_VPC_NETWORKS_ENABLED=false \
  --add-host host.docker.internal:host-gateway \
  -v /var/run/docker.sock:/var/run/docker.sock -v floci-data:/app/data \
  floci/floci:2.8.0

docker run -d --name local-console --network local-aws \
  -p 127.0.0.1:3701:3701 \
  -e AWS_ENDPOINT_URL=http://localhost.floci.io:4566 -e AWS_REGION=ap-southeast-1 \
  ghcr.io/ngtrthvu3007/local-console:latest
```

Want the [AI service](./ai.md) too? Start it on the same network with the name `ai`, which is where the console looks for it:

```bash
docker run -d --name local-console-ai --network local-aws --network-alias ai \
  -p 127.0.0.1:3702:3702 \
  ghcr.io/ngtrthvu3007/local-console-ai:latest
```

Apps on your machine then use `http://localhost:3702`, and containers on `local-aws` use `http://ai:3702`. For Lambda functions, add this option to the `docker run` command for `floci`, before the image name:

```bash
-e "FLOCI_SERVICES_LAMBDA_DOCKER_FLAGS=--env AWS_ENDPOINT_URL_BEDROCK_RUNTIME=http://ai:3702"
```

Is `floci` already running? Remove it with `docker stop floci` and `docker rm floci`, then run its command again. Your data stays in the `floci-data` volume, but standalone ECS tasks are lost.

## Run as Floci's web console

Already running Floci your own way? Local Console follows the [Floci console contract](https://github.com/floci-io/floci/blob/main/docs/ui/console-contract.md) and is listed as a [known console](https://github.com/floci-io/floci/blob/main/docs/ui/console-contract.md#known-consoles) in Floci's docs, so Floci can start it for you instead of its built-in UI. Set one variable on Floci and leave the rest as it is:

```yaml
environment:
  FLOCI_SERVICES_UI_IMAGE: ghcr.io/ngtrthvu3007/local-console:latest
```

Then open **<http://localhost:4566/_floci/ui>**. Floci starts the console on port `4500` and sends you there. Ports, region and data volume come from your Floci settings, so ElastiCache and RDS only work from your machine if your Floci publishes their ports.

Floci doesn't start the [AI service](./ai.md). To use it, [add the `ai` service](./ai.md#add-it-to-your-compose-file) to your compose file and [turn it on](./ai.md#turn-it-on). The console runs on the same Docker network as Floci, so it finds `ai` with no other setting.

Floci not in Compose? Use the `ai` command from [Run with `docker run`](#run-with-docker-run) with your Floci's network, and for Lambda functions give Floci the same `FLOCI_SERVICES_LAMBDA_DOCKER_FLAGS` setting. The network has to be one you made with `docker network create`, or Docker rejects `--network-alias`.

Is your Floci on Docker's default network? To move it to your own network, you have to remove its container. Your data comes back only if the new container has the same volume or folder, or a copy of it, at `/app/data`. Standalone ECS tasks are lost. Started Floci with `--rm`? Stopping removes it, so do step 3 before step 2.

1. Make a network: `docker network create <your-network>`.
2. Stop Floci: `docker stop <floci-container>`.
3. No `-v` for `/app/data` in your `docker run` command? Copy the data out: `docker cp <floci-container>:/app/data <new-folder>`.
4. Remove the container: `docker rm <floci-container>`.
5. Run the same command again with `--network <your-network>` and the same other options. If you did step 3, add `-v <full-path-to-new-folder>:/app/data`.

## Open the console

Open **<http://localhost:3701>**. On Console Home you'll find:

- **Floci** status and version under the title, with **Change version** and **Reset data** to wipe everything.
- **Get started**: three steps on your first visit.
- **Connect your app**: the environment variables to paste, for apps on your machine and inside Docker.
- **Connect your AI agent**: the [MCP](./mcp.md) settings for common clients.
- **Continue where you left off**: the pages you opened last.

Press `/` anywhere to find a service or one of your resources by name. More on search, pinned services and the rest in [Using the console](./console.md).

Floci not running yet? Every page but Home and the AI pages shows the command to start it, then loads by itself once Floci is up. Home says Floci isn't responding.

::: warning Open it through localhost
The API (`/api`), the AWS proxy (`/aws`) and the MCP server (`/mcp`) only answer on `localhost`, `127.0.0.1` or `[::1]`. Open the console any other way and you get a `403`.
:::

## Region

The console starts in the region set with `AWS_REGION` (default `ap-southeast-1`). Use the same region as your app, or your app's resources won't show up.

Want to look at another region? Pick it from the region menu in the header. Your browser remembers it, and a banner reminds you that you're not in `AWS_REGION`. **Reset to AWS_REGION** takes you back. The MCP server always uses `AWS_REGION`. To change `AWS_REGION` itself:

```bash
AWS_REGION=us-east-1 docker compose up -d
```

PowerShell: `$env:AWS_REGION="us-east-1"; docker compose up -d`.

## Connect your app

Point your AWS SDK at Floci. Any credentials work:

```bash
AWS_ENDPOINT_URL=http://localhost:4566   # app inside the same compose: http://localhost.floci.io:4566
AWS_ACCESS_KEY_ID=test
AWS_SECRET_ACCESS_KEY=test
AWS_REGION=ap-southeast-1
AWS_DEFAULT_REGION=ap-southeast-1        # read by Python (boto3)
```

- **S3** clients should use path-style addressing (`forcePathStyle: true` in the JavaScript SDK). Without it, apps in other containers can't reach your buckets.
- **Most resource pages** have a **Connect** card with Node.js and Python code to copy, using the AWS SDK or the client the resource needs (database, Redis, RabbitMQ), with the resource's name, URL or ARN already filled in.
- **RDS**: from your machine (DBeaver, `psql`, your app), connect to `localhost:<port>`. From Lambda or apps in the same compose, use the endpoint Floci returns. The database page shows both.
- **SNS → HTTP endpoint on your machine**: subscribe `http://host.docker.internal:<port>/...`, because inside Floci `localhost` means Floci itself. Then confirm the subscription with the `SubscribeURL` from the first message.

## Offline use

Floci returns URLs with `localhost.floci.io` in them (SQS queue URLs, Redis endpoints, CloudFront local URLs…). Public DNS points that name at your own machine, `127.0.0.1`. Offline, or on a network that blocks this? Add this line to your [hosts file](<https://en.wikipedia.org/wiki/Hosts_(file)>):

```text
127.0.0.1 localhost.floci.io
```

Wildcard names such as `<id>.cloudfront.localhost.floci.io` can't go in a hosts file, so CloudFront local URLs still need DNS.

## First use of some services

Some services need an extra image, and Floci pulls it the first time you use them. So the first call is slow and needs internet. After that it's fast:

| First…                    | Pulls                    |
| ------------------------- | ------------------------ |
| Lambda invoke             | the Lambda runtime image |
| ElastiCache cluster       | Valkey                   |
| Amazon MQ broker          | RabbitMQ                 |
| RDS database of an engine | PostgreSQL or MySQL      |
| DocumentDB cluster        | MongoDB                  |
| ECS task                  | the task's image         |
| EC2 instance of an AMI    | the AMI's image          |

## Data, reset and updates

- Your data survives restarts, thanks to `FLOCI_STORAGE_MODE: hybrid`.
- **Reset data** on Console Home wipes every service in every region. DocumentDB and Amazon MQ containers keep running, so run `docker compose restart floci` afterwards (the reset dialog shows the command). On Floci before 2.7.0, Redis and RDS containers keep running too. Used ECR, for example through `cdk bootstrap`? Its `floci-aws-ecr-registry` container is still there after the restart. Remove it with `docker rm -f floci-aws-ecr-registry`.
- To start from scratch, run `docker compose down -v`. With the AI service running, use `docker compose --profile ai down -v`.
- To update the console, run `docker compose pull console`, then `docker compose up -d console`. You can see which version you're on in Console Home or `/api/health`.
- Using the AI service? Those two commands leave it as it is. Update both: `docker compose --profile ai pull console ai`, then `docker compose --profile ai up -d console ai`.
