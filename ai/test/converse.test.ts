import {
  BedrockRuntimeClient,
  ConverseCommand,
  ConverseStreamCommand,
  InvokeModelCommand,
  InvokeModelWithResponseStreamCommand,
} from "@aws-sdk/client-bedrock-runtime";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.ts";
import { AwsError, type AwsErrorType } from "../src/aws/errors.ts";
import { DEV_VERSION, MAX_BODY_BYTES } from "../src/constants.ts";
import { createListener } from "../src/listener.ts";
import { stubModel } from "../src/models/stub.ts";
import type { ChatModel } from "../src/models/types.ts";
import { listenOnFreePort, LOOPBACK, SOCKET_TEST_TIMEOUT_MS } from "./helpers.ts";

const ARN = "arn:aws:bedrock:us-east-1:000000000000:inference-profile/us.anthropic.claude-3-haiku";
const BASE64 = "iVBORw0KGgo=";
const UNSUPPORTED = [
  ["converse-stream", "ConverseStream"],
  ["invoke", "InvokeModel"],
  ["invoke-with-response-stream", "InvokeModelWithResponseStream"],
] as const;

const stubText = (modelId: string) => `Local Console stub response for model=${modelId}`;
const userSays = (...content: unknown[]) => ({ messages: [{ role: "user", content }] });
const image = (format: string, bytes: string) => ({ image: { format, source: { bytes } } });
const HI = userSays({ text: "hi" });

type PostOptions = {
  modelId?: string;
  action?: string;
  model?: ChatModel;
  headers?: Record<string, string>;
};

const post = (
  body: string,
  { modelId = "m", action = "converse", model = stubModel, headers }: PostOptions = {},
) =>
  createApp({ model, version: DEV_VERSION }).request(`/model/${modelId}/${action}`, {
    method: "POST",
    headers,
    body,
  });

const postJson = (request: unknown, options?: PostOptions) =>
  post(JSON.stringify(request), options);

async function expectRefused(response: Response, ...fragments: string[]) {
  expect(response.status).toBe(400);
  expect(response.headers.get("x-amzn-errortype")).toBe("ValidationException");
  const body = await response.text();
  for (const fragment of fragments) expect(body).toContain(fragment);
}

afterEach(() => vi.restoreAllMocks());

describe("Converse", () => {
  it("answers with the stub text of the decoded model id", async () => {
    const response = await postJson(HI, { modelId: encodeURIComponent(ARN) });
    expect(response.status).toBe(200);
    const outputTokens = Math.ceil(stubText(ARN).length / 4);
    expect(await response.json()).toEqual({
      output: { message: { role: "assistant", content: [{ text: stubText(ARN) }] } },
      stopReason: "end_turn",
      usage: { inputTokens: 1, outputTokens, totalTokens: outputTokens + 1 },
      metrics: { latencyMs: expect.any(Number) },
    });
  });

  // Typed SDKs read it into a long
  it("gives the latency as a whole number", async () => {
    vi.spyOn(performance, "now").mockReturnValueOnce(0).mockReturnValueOnce(2.6);
    expect(await (await postJson(HI)).json()).toMatchObject({ metrics: { latencyMs: 3 } });
  });

  // 9 characters in all, and a blank text still counts as one token
  it.each([
    [["abcd", "efgh", "i"], 3],
    [[""], 1],
  ])("counts the input tokens of the texts %j", async (texts, inputTokens) => {
    const messages = texts.map((text, index) => ({
      role: index % 2 ? "assistant" : "user",
      content: [{ text }],
    }));
    const response = await postJson({ messages });
    expect(await response.json()).toMatchObject({ usage: { inputTokens } });
  });

  it("gives the same answer with credentials and without", async () => {
    const authorization = "AWS4-HMAC-SHA256 Credential=nobody, Signature=wrong";
    for (const value of [undefined, authorization, "Bearer nonsense"]) {
      const headers = value ? { authorization: value } : undefined;
      const response = await postJson(HI, { headers });
      expect(await response.json()).toMatchObject({
        output: { message: { content: [{ text: stubText("m") }] } },
      });
    }
  });

  it.each([
    ["a PNG image", userSays(image("png", BASE64))],
    ["a JPEG image", userSays(image("jpeg", BASE64))],
    ["a GIF image", userSays(image("gif", BASE64))],
    ["a WebP image", userSays(image("webp", BASE64))],
    ["an empty image", userSays(image("png", ""))],
    ["temperature and topP at 0", { ...HI, inferenceConfig: { temperature: 0, topP: 0 } }],
    ["temperature and topP at 1", { ...HI, inferenceConfig: { temperature: 1, topP: 1 } }],
    ["fields the stub doesn't use", { ...HI, system: [{ text: "Be short" }], other: 1 }],
    ["maxTokens", { ...HI, inferenceConfig: { maxTokens: 10 } }],
  ])("accepts %s", async (_, request) => {
    expect((await postJson(request)).status).toBe(200);
  });

  it.each([
    ["no messages", {}, "at messages"],
    ["empty messages", { messages: [] }, "at messages"],
    [
      "the role system",
      { messages: [{ role: "system", content: [{ text: "hi" }] }] },
      "at messages[0].role",
    ],
    ["empty content", userSays(), "at messages[0].content"],
    ["a text that isn't a string", userSays({ text: 1 }), "at messages[0].content[0].text"],
    [
      "bytes that aren't base64",
      userSays(image("png", "!!!notbase64")),
      "at messages[0].content[0].image.source.bytes",
    ],
    [
      "base64 without its padding",
      userSays(image("png", "iVBORw0KGgo")),
      "at messages[0].content[0].image.source.bytes",
    ],
    [
      "the image format bmp",
      userSays(image("bmp", BASE64)),
      "at messages[0].content[0].image.format",
    ],
    [
      "temperature below 0",
      { ...HI, inferenceConfig: { temperature: -0.1 } },
      "at inferenceConfig.temperature",
    ],
    [
      "temperature above 1",
      { ...HI, inferenceConfig: { temperature: 1.1 } },
      "at inferenceConfig.temperature",
    ],
    [
      "temperature as a text",
      { ...HI, inferenceConfig: { temperature: "0.5" } },
      "at inferenceConfig.temperature",
    ],
    ["topP below 0", { ...HI, inferenceConfig: { topP: -0.1 } }, "at inferenceConfig.topP"],
    ["topP above 1", { ...HI, inferenceConfig: { topP: 1.1 } }, "at inferenceConfig.topP"],
  ])("refuses %s and names the field", async (_, request, field) => {
    await expectRefused(await postJson(request), field);
  });

  it.each([
    [{ document: { format: "pdf" } }, "document is not supported yet"],
    [{ toolResult: {} }, "toolResult is not supported yet"],
    [{ text: "hi", video: {} }, "video is not supported yet"],
    [{}, "is not supported yet"],
    [{ text: "hi", ...image("png", BASE64) }, "is not supported yet"],
  ])("refuses the content block %j", async (block, message) => {
    const response = await postJson(userSays({ text: "hi" }, block));
    await expectRefused(response, message, "at messages[0].content[1]");
  });

  // One entry for each problem would make the answer megabytes long
  it("lists only the first problems of a body", async () => {
    const response = await postJson(userSays(...Array(50).fill({})));
    const body = await response.text();
    expect(body).toContain("at messages[0].content[0]");
    expect(body).not.toContain("at messages[0].content[10]");
  });

  it(
    "refuses a body with more bad blocks than zod can collect",
    { timeout: SOCKET_TEST_TIMEOUT_MS },
    async () => {
      const content = Array(200_000).fill({});
      const response = await postJson({ messages: [{ role: "user", content }] });
      await expectRefused(response, "The request body has too many invalid fields to list.");
    },
  );

  it.each([{ tools: [] }, {}, null])("refuses toolConfig %j", async (toolConfig) => {
    const response = await postJson({ ...HI, toolConfig });
    await expectRefused(response, "Tool use (toolConfig) is not supported yet.");
  });

  it("says tool use isn't supported in a body with more problems than it lists", async () => {
    const request = { ...userSays(...Array(50).fill({})), inferenceConfig: 1, toolConfig: {} };
    await expectRefused(await postJson(request), "Tool use (toolConfig) is not supported yet.");
  });

  // A SyntaxError quotes the body, so it must not reach the log
  it.each(['{"messages": secret-prompt', ""])(
    "refuses the body %j, which isn't JSON, and logs nothing",
    async (body) => {
      const log = vi.spyOn(console, "error");
      await expectRefused(await post(body), "The request body is not valid JSON.");
      expect(log).not.toHaveBeenCalled();
    },
  );

  it.each(["[]", "null", '"text"'])("refuses the body %s, which isn't an object", async (body) => {
    await expectRefused(await post(body), "expected object");
  });

  it.each<[AwsErrorType, number]>([
    ["ValidationException", 400],
    ["AccessDeniedException", 403],
    ["ResourceNotFoundException", 404],
    ["ModelTimeoutException", 408],
    ["ModelErrorException", 424],
    ["ThrottlingException", 429],
    ["InternalServerException", 500],
  ])("answers %s from the model with status %i", async (type, status) => {
    const failing: ChatModel = {
      mode: "stub",
      converse: () => Promise.reject(new AwsError(type, "No.")),
    };
    const response = await postJson(HI, { model: failing });
    expect(response.status).toBe(status);
    expect(response.headers.get("x-amzn-errortype")).toBe(type);
    expect(await response.json()).toEqual({ message: "No." });
  });
});

describe("the operations that aren't supported yet", () => {
  it.each(UNSUPPORTED)("names %s as %s without reading the body", async (action, operation) => {
    const message = `${operation} is not supported yet.`;
    // A body that never ends: to read it would hang
    const unread = await createApp({ model: stubModel, version: DEV_VERSION }).request(
      `/model/m/${action}`,
      {
        method: "POST",
        body: new ReadableStream(),
        duplex: "half",
      },
    );
    await expectRefused(unread, message);

    const headers = { "content-length": String(MAX_BODY_BYTES + 1) };
    await expectRefused(await post("x", { action, headers }), message);
  });
});

describe("the AWS SDK for JavaScript", { timeout: SOCKET_TEST_TIMEOUT_MS }, () => {
  const { server, close } = createListener(
    createApp({ model: stubModel, version: DEV_VERSION }).fetch,
  );
  let client: BedrockRuntimeClient;

  beforeAll(async () => {
    const port = await listenOnFreePort(server);
    client = new BedrockRuntimeClient({
      endpoint: `http://${LOOPBACK}:${port}`,
      region: "us-east-1",
      credentials: { accessKeyId: "test", secretAccessKey: "test" },
      maxAttempts: 1,
    });
  });
  afterAll(async () => {
    client.destroy();
    await close();
  });

  const messages = [{ role: "user" as const, content: [{ text: "hi" }] }];

  it("reads the Converse answer for an ARN and an image", async () => {
    const answer = await client.send(
      new ConverseCommand({
        modelId: ARN,
        messages: [
          {
            role: "user",
            content: [
              { text: "hi" },
              { image: { format: "png", source: { bytes: new Uint8Array([137, 80, 78, 71]) } } },
            ],
          },
        ],
      }),
    );
    expect(answer.output?.message?.content).toEqual([{ text: stubText(ARN) }]);
    expect(answer.stopReason).toBe("end_turn");
    expect(answer.metrics?.latencyMs).toEqual(expect.any(Number));
  });

  const refused = (operation: string) => ({
    name: "ValidationException",
    message: `${operation} is not supported yet.`,
  });

  it("reports ConverseStream and InvokeModel as ValidationException", async () => {
    const modelId = ARN;
    await expect(
      client.send(new ConverseStreamCommand({ modelId, messages })),
    ).rejects.toMatchObject(refused("ConverseStream"));
    await expect(
      client.send(new InvokeModelCommand({ modelId, body: "{}" })),
    ).rejects.toMatchObject(refused("InvokeModel"));
    await expect(
      client.send(new InvokeModelWithResponseStreamCommand({ modelId, body: "{}" })),
    ).rejects.toMatchObject(refused("InvokeModelWithResponseStream"));
  });
});
