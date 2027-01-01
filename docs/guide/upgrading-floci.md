---
description: "Change the Floci version Local Console runs against: back up your data, set FLOCI_VERSION, apply it, and what to do when a version isn't tested yet."
---

# Upgrading Floci

This release supports Floci **2.6.0** and newer and is tested with **2.8.0**. The compose file in [Getting started](./getting-started.md) uses 2.8.0 unless you set `FLOCI_VERSION`.

## Do I need to upgrade?

No. If things work, stay where you are. Each Local Console release supports a range of Floci versions:

| Local Console | Floci supported | Tested with |
| ------------- | --------------- | ----------- |
| 1.4           | 2.6.0 and newer | 2.8.0       |
| 1.3           | 2.6.0 and newer | 2.7.0       |
| 1.1 to 1.2    | 2.6.0 and newer | 2.6.0       |
| 1.0           | 2.4.0           | 2.4.0       |

## Upgrade only the console

Pull the new image and keep Floci where it is. Put your current Floci version in a `.env` file next to your `docker-compose.yml` first, so the new compose file doesn't move it:

```sh
FLOCI_VERSION=2.6.0
```

Then pull and start the console:

```sh
docker compose pull console
docker compose up -d console
```

Using the AI service? Those two commands leave it on its old image. To update it too, see [AI on your machine › Update it](./ai.md#update-it).

With `docker run`, pull `ghcr.io/ngtrthvu3007/local-console:latest`, remove the old container with `docker rm -f local-console`, then run the `local-console` command from [Run with docker run](./getting-started.md#run-with-docker-run) again. For an `ai` container made that way, pull `ghcr.io/ngtrthvu3007/local-console-ai:latest`, remove it with `docker rm -f local-console-ai`, then run its command from the same section again. Floci isn't touched.

## Back up your data first

Your data lives in the volume Floci mounts at `/app/data`. Docker Compose puts the project name in front of its name (`myapp_floci-data`), so copy it through the Floci container instead of by name. Stop the stack, then copy the data to a file:

```sh
docker compose stop
docker run --rm --volumes-from "$(docker compose ps -aq floci)" -v "$PWD":/backup alpine \
  tar czf /backup/floci-data.tgz -C /app/data .
```

With `docker run`, write `--volumes-from floci` instead.

To restore, stop the stack, empty the volume, then unpack the file:

```sh
docker compose stop
docker run --rm --volumes-from "$(docker compose ps -aq floci)" -v "$PWD":/backup alpine \
  sh -c 'find /app/data -mindepth 1 -delete && tar xzf /backup/floci-data.tgz -C /app/data'
```

RDS, DocumentDB and Amazon MQ also keep data in volumes Floci creates. List them with `docker volume ls` (their names start with `floci-`), and back up each one by name:

```sh
docker run --rm -v <volume>:/data -v "$PWD":/backup alpine tar czf /backup/<volume>.tgz -C /data .
```

To restore one, use the restore command above with `-v <volume>:/data` in place of `--volumes-from …`, and `/data` in place of `/app/data`.

## Change the Floci version

With Docker Compose:

1. Put the version in a `.env` file next to your `docker-compose.yml`:

   ```sh
   FLOCI_VERSION=2.8.0
   ```

2. Apply it:

   ```sh
   docker compose up -d floci
   ```

With `docker run`, remove the container and start it again with the new tag. The volume keeps your data:

```sh
docker rm -f floci
```

Then run the `floci` command from [Run with docker run](./getting-started.md#run-with-docker-run) with `floci/floci:<version>`.

If Floci starts the console for you (the [web console setup](./getting-started.md#run-as-floci-s-web-console)), change the Floci image tag the same way. The console follows.

Check the running version on Home, or at `http://localhost:4566/_floci/info`. The **Change version** button on Home shows the compose steps.

## Go back to an older version

Going back can lose data, because an older Floci can't read the new fields. Everything else we checked stays:

- **2.8.0 to 2.7.0** loses your EventBridge schedules and S3 vector buckets.
- **2.7.0 to 2.6.0** loses the DocumentDB cluster list.

Restore your backup first, then set the older `FLOCI_VERSION` and apply it.

## What changed per version

- **2.6.0:** the oldest version this release supports.
- **2.7.0:** EventBridge `anything-but` with `wildcard` matches, Cognito emails a code on Reset password, and API Gateway no longer accepts access tokens on a Cognito authorizer. AppSync returns the schema in a different shape; the console reads both. The SSH port of EC2 instances and the ports of Amazon MQ brokers and AppSync helper containers bind `127.0.0.1` like Floci's own port, instead of every interface.
- **2.8.0:** closer to AWS in small ways that can show in your app. Cancelling a KMS key's deletion leaves the key Disabled. Path values reach a Lambda function behind API Gateway as the caller encoded them. The executions of an Express state machine can't be listed. A missing schedule group or event bus is an error, not an empty list. SQS, DynamoDB, EC2 and CloudWatch Logs refuse more values AWS refuses. It also fixes two gaps: schedules deliver to Kinesis, and Cognito calls the pre sign-up trigger on the first federated sign-in.

If you turn on IAM enforcement in Floci, 2.8.0 also checks permissions between services: SNS, S3, EventBridge and Scheduler deliver only when a policy or role allows it. The console doesn't add those policies, so links you make in it may not deliver. Enforcement is off by default.

## What "not tested" means

When Floci is newer than 2.8.0, or a build without a version number such as `nightly`, Home shows "Not tested with Floci X yet." Most things work, but we haven't checked them against that version. Some notes in these docs may no longer apply.

When Floci is older than 2.6.0, Home shows a warning. Some pages may fail. Move to 2.6.0 or newer, or keep the previous Local Console `X.Y` tag (see [Versioning](../versioning.md#supported-floci-versions)).

## Staying on an older version

Floci 2.6.0 works with this release. Set `FLOCI_VERSION=2.6.0` and apply it. The notes in the service pages that say "Floci before 2.7.0", "Floci before 2.8.0" or "Floci 2.6.0" apply to you. On 2.6.0, EC2 instances, Amazon MQ brokers and AppSync helper containers publish their ports on all interfaces (`0.0.0.0`), so other machines on your network can reach them. Going back from a newer version can leave data the older one can't read, so restore your backup first.

## Ask your AI assistant

The MCP tool `floci_read_status` returns `version`, `baseVersion` and `testedVersion`, so an assistant can tell whether you're on a tested version.
