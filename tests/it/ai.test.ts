import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  BedrockRuntimeClient,
  ConverseCommand,
  type ConverseCommandInput,
  ConverseStreamCommand,
} from "@aws-sdk/client-bedrock-runtime";
import { CloudWatchLogsClient, DeleteLogGroupCommand } from "@aws-sdk/client-cloudwatch-logs";
import {
  DeleteFunctionCommand,
  InvokeCommand,
  LambdaClient,
  Runtime,
} from "@aws-sdk/client-lambda";
import {
  consoleApi,
  consoleConfig,
  createTestFunction,
  FUNCTION_TIMEOUT_SECONDS,
  uniqueName,
  viaConsole,
  waitFor,
} from "./helpers.ts";

const AI_URL = process.env.LOCAL_CONSOLE_AI_URL ?? "http://localhost:3702";
const AI_START_TIMEOUT_MS = 30_000;
const AI_ATTEMPT_TIMEOUT_MS = 5_000;

const MODEL_ID = "amazon.nova-lite-v1:0";
const INPUT: ConverseCommandInput = {
  modelId: MODEL_ID,
  messages: [{ role: "user", content: [{ text: "Hello" }] }],
};
const STUB_ANSWER = `Local Console stub response for model=${MODEL_ID}`;
const LAMBDA_HINT = `The Lambda didn't get the AI service's answer. If Floci answered, add this line to .env and run "docker compose --profile ai up -d" again:
AI_LAMBDA_DOCKER_FLAGS=--env AWS_ENDPOINT_URL_BEDROCK_RUNTIME=http://ai:3702`;

// No endpoint in the code: where the call goes is up to what Floci puts in the function's environment
const LAMBDAS = [
  {
    sdk: "the JavaScript SDK",
    name: uniqueName("ai-node"),
    runtime: Runtime.nodejs22x,
    file: "index.mjs",
    source: `
import { BedrockRuntimeClient, ConverseCommand } from "@aws-sdk/client-bedrock-runtime";
export const handler = async () => {
  const command = new ConverseCommand(${JSON.stringify(INPUT)});
  const { output } = await new BedrockRuntimeClient().send(command);
  return output.message.content[0].text;
};
`,
  },
  {
    sdk: "boto3",
    name: uniqueName("ai-python"),
    runtime: Runtime.python312,
    file: "index.py",
    source: `
import boto3

def handler(event, context):
    answer = boto3.client("bedrock-runtime").converse(**${JSON.stringify(INPUT)})
    return answer["output"]["message"]["content"][0]["text"]
`,
  },
];

let bedrock: BedrockRuntimeClient;
let lambda: LambdaClient;
let logs: CloudWatchLogsClient;

beforeAll(async () => {
  const config = viaConsole((await consoleConfig()).region);
  bedrock = new BedrockRuntimeClient({ ...config, endpoint: AI_URL });
  lambda = new LambdaClient(config);
  logs = new CloudWatchLogsClient(config);

  // The workflows wait for the console only, and a port Docker has just published can answer nothing
  await waitFor(
    `the AI service at ${AI_URL} (compose profile "ai")`,
    async () => {
      const signal = AbortSignal.timeout(AI_ATTEMPT_TIMEOUT_MS);
      return (await fetch(`${AI_URL}/_ai/status`, { signal })).ok || undefined;
    },
    { timeoutMs: AI_START_TIMEOUT_MS },
  );
});

afterAll(async () => {
  bedrock.destroy();
  const quiet = (promise: Promise<unknown>) => promise.catch(() => {});
  for (const { name } of LAMBDAS) {
    await quiet(lambda.send(new DeleteFunctionCommand({ FunctionName: name })));
    await quiet(logs.send(new DeleteLogGroupCommand({ logGroupName: `/aws/lambda/${name}` })));
  }
});

describe("AI service", () => {
  it("answers Converse from the JavaScript SDK over HTTP/2", async () => {
    const { output } = await bedrock.send(new ConverseCommand(INPUT));

    expect(output?.message?.content).toEqual([{ text: STUB_ANSWER }]);
  });

  it("answers Converse over HTTP/1.1", async () => {
    const response = await fetch(`${AI_URL}/model/${encodeURIComponent(MODEL_ID)}/converse`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ messages: INPUT.messages }),
    });

    expect(await response.json()).toMatchObject({
      output: { message: { content: [{ text: STUB_ANSWER }] } },
    });
  });

  it("refuses ConverseStream with a ValidationException", async () => {
    await expect(bedrock.send(new ConverseStreamCommand(INPUT))).rejects.toMatchObject({
      name: "ValidationException",
    });
  });

  it("gives its status through the console", async () => {
    const { status, body } = await consoleApi("GET", "/api/ai/_ai/status");

    expect(status).toBe(200);
    expect(body).toMatchObject({ mode: "stub" });
  });

  it.each(LAMBDAS)("answers a Lambda that uses $sdk", async ({ name, runtime, file, source }) => {
    await createTestFunction(lambda, {
      name,
      runtime,
      file,
      source,
      timeout: FUNCTION_TIMEOUT_SECONDS,
    });
    const { Payload } = await lambda.send(new InvokeCommand({ FunctionName: name }));

    expect(JSON.parse(Payload!.transformToString()), LAMBDA_HINT).toBe(STUB_ANSWER);
  });
});
