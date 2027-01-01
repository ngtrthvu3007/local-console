---
description: "Call Amazon Bedrock on your own machine. Local Console's AI service answers Converse with a stub, for apps on your machine, apps in Compose and Lambda functions in Floci."
---

# AI on your machine

Local Console has an AI service for apps that use Amazon Bedrock. Your app or Lambda function calls `Converse` as usual, and the answer comes from your own machine, with no AWS account and no cost.

It's off until you turn it on. It runs in its own container, `ai`, on port `3702`.

## What it does today

The service is a **stub**: it doesn't run a real model yet. Whatever you ask, the answer is a fixed text with the model ID from your request:

```text
Local Console stub response for model=amazon.nova-lite-v1:0
```

That's enough to check that your app builds the request, reaches Bedrock and reads the answer. Any model ID works.

| You send                                                               | You get                                      |
| ---------------------------------------------------------------------- | -------------------------------------------- |
| `Converse` with text and images                                        | The stub answer                              |
| `ConverseStream` (streaming)                                           | `400 ValidationException`, not supported yet |
| `InvokeModel` or `InvokeModelWithResponseStream`                       | `400 ValidationException`, not supported yet |
| `Converse` with tool use (`toolConfig`)                                | `400 ValidationException`, not supported yet |
| `Converse` with a document, or any block other than `text` and `image` | `400 ValidationException`, not supported yet |
| Another Bedrock Runtime call, such as `ApplyGuardrail`                 | `404 ResourceNotFoundException`              |

- `system`, `maxTokens`, `guardrailConfig` and other settings are accepted and ignored. `temperature` and `topP` must be between 0 and 1.
- The token counts in `usage` are rough.
- Any credentials work.
- Web pages can't use the Bedrock API on port `3702`: a request with an `Origin` header gets a `403`. Call it from your app's server or a Lambda function.

::: warning Using streaming or `InvokeModel`?
Floci's own Bedrock stub answers `ConverseStream` and `InvokeModel`. This service doesn't, so those calls start to fail when you point Bedrock at it.
:::

## Turn it on

Your compose file needs an `ai` service. If it has none, [add it](#add-it-to-your-compose-file) first.

::: warning Check your data first
A change to `floci`, such as the line from [Add it to your compose file](#add-it-to-your-compose-file), makes the next `docker compose up -d` recreate it. With the [Getting started](./getting-started.md#run-with-docker-compose) file your data stays, but standalone ECS tasks are lost. With your own file, check first: by default Floci keeps data only in memory, and removing or recreating it erases all of it. Data stays only if Floci already saves it to disk (for example with `FLOCI_STORAGE_MODE: hybrid`) and the new container has the same volume or folder at `/app/data`.
:::

Then start it:

```bash
docker compose --profile ai up -d
```

Or put this line in the `.env` file next to `docker-compose.yml` (create the file if it isn't there), and a plain `docker compose up -d` starts the AI service too:

```sh
COMPOSE_PROFILES=ai
```

To check that it answers:

```bash
curl http://localhost:3702/model/amazon.nova-lite-v1:0/converse \
  -H "content-type: application/json" \
  -d '{"messages":[{"role":"user","content":[{"text":"Hello"}]}]}'
```

Not using Compose? Start it as in [Run with `docker run`](./getting-started.md#run-with-docker-run).

The console's sidebar has an **AI** group, with Overview and Bedrock. Both say whether the service is running.

## Add it to your compose file

Add the `ai` service, and one line to the `environment` of `floci`. Already have `FLOCI_SERVICES_LAMBDA_DOCKER_FLAGS` there? Don't add a second one: keep one line with all the flags, and put `${AI_LAMBDA_DOCKER_FLAGS:-}` after yours, with a space. Keep everything else as it is:

```yaml
services:
  floci:
    environment:
      FLOCI_SERVICES_LAMBDA_DOCKER_FLAGS: ${AI_LAMBDA_DOCKER_FLAGS:-}

  ai:
    image: ghcr.io/ngtrthvu3007/local-console-ai:latest
    profiles:
      - ai
    ports:
      - "127.0.0.1:3702:3702"
```

- The AI service has no login, so keep its port on `127.0.0.1`.
- Do `floci` and the console have a `networks:` setting in your file? Give `ai` the same one, or they can't reach it.
- The line on `floci` is for [Lambda](#lambda-function-in-floci). It stays empty until you set `AI_LAMBDA_DOCKER_FLAGS`.
- Pin your console to a version? Use the same tag for `local-console-ai`. That image starts at `1.4`, so move an older pin up to `1.4` or later first.
- The next `docker compose up -d` recreates Floci. With your own compose file, [check your data first](#turn-it-on).

## Update it

`docker compose pull console` leaves `ai` on its old image. Update both together:

```bash
docker compose --profile ai pull console ai
docker compose --profile ai up -d console ai
```

## Connect your app

Set `AWS_ENDPOINT_URL_BEDROCK_RUNTIME`. It moves only the Bedrock Runtime calls to the AI service: S3, SQS and the other services still go to Floci.

The AWS SDK for JavaScript v3, boto3 and the AWS SDK for Go v2 read this variable. Versions from before late 2023 don't. With an older version or another SDK, set the endpoint in your code: `endpoint` in JavaScript, `endpoint_url` in boto3. An endpoint set in code wins over the variable.

### App on your machine

Use `http://localhost:3702`. Keep `AWS_ENDPOINT_URL` for your other services, as in [Connect your app](./getting-started.md#connect-your-app).

For example, in a project with `@aws-sdk/client-bedrock-runtime` installed, save this as `converse.mjs`:

```js
import { BedrockRuntimeClient, ConverseCommand } from "@aws-sdk/client-bedrock-runtime";

const client = new BedrockRuntimeClient();
const { output } = await client.send(
  new ConverseCommand({
    modelId: "amazon.nova-lite-v1:0",
    messages: [{ role: "user", content: [{ text: "Hello" }] }],
  }),
);
console.log(output.message.content[0].text);
```

Then run it:

```bash
export AWS_ENDPOINT_URL_BEDROCK_RUNTIME=http://localhost:3702
export AWS_ACCESS_KEY_ID=test
export AWS_SECRET_ACCESS_KEY=test
export AWS_REGION=ap-southeast-1
node converse.mjs
```

It prints `Local Console stub response for model=amazon.nova-lite-v1:0`.

### App in Compose

Use the service name, `ai`. Inside a container, `localhost` means the container itself.

```yaml
services:
  app:
    environment:
      AWS_ENDPOINT_URL: http://localhost.floci.io:4566
      AWS_ENDPOINT_URL_BEDROCK_RUNTIME: http://ai:3702
```

The app must be on the same Docker network as the `ai` service. It still needs a region and test credentials.

### Lambda function in Floci

Add this line to `.env`:

```sh
AI_LAMBDA_DOCKER_FLAGS=--env AWS_ENDPOINT_URL_BEDROCK_RUNTIME=http://ai:3702
```

With your own compose file, [check your data first](#turn-it-on). Then run this again:

```bash
docker compose --profile ai up -d
```

Floci is recreated with the new setting. With the Getting started file your data stays, but standalone ECS tasks are lost.

Your functions need no change: create the Bedrock client without an endpoint. The setting applies to every function, and it wins over a variable of the same name in the function's own configuration.

## Which answer did you get?

Floci has a Bedrock stub of its own. So when your app or function isn't pointed at the AI service, you may see no error: Floci answers instead. The text tells you who it was:

| The answer starts with        | Who answered                                                                                              |
| ----------------------------- | --------------------------------------------------------------------------------------------------------- |
| `Local Console stub response` | The AI service.                                                                                           |
| `Floci stub response`         | Floci. Check `AWS_ENDPOINT_URL_BEDROCK_RUNTIME` in your app, or `AI_LAMBDA_DOCKER_FLAGS` for your Lambda. |

## Turn it off

```bash
docker compose stop ai
```

::: warning Use the profile with `down`
With your own compose file, [check your data first](#turn-it-on): `down` removes Floci too. To remove the containers, `ai` included, run:

```bash
docker compose --profile ai down
```

On some setups, a plain `docker compose down` may leave `ai` running.
:::

To keep it off, remove `COMPOSE_PROFILES=ai` from `.env`. If you never added `AI_LAMBDA_DOCKER_FLAGS` there, that's all. If you did, remove that line too and recreate Floci, or your functions' Bedrock calls fail while the AI service is off. With your own compose file, [check your data first](#turn-it-on). Then run `docker compose up -d`, which recreates Floci.

## More

- Something not working? See [Troubleshooting](./troubleshooting.md#ai-service).
- What isn't supported: [Known limitations](./limitations.md#ai-service).
- Need another port? See [Configuration › AI service](./configuration.md#ai-service).
