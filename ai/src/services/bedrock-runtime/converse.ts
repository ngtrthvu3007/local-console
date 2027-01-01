import type { ConverseResponse } from "@aws-sdk/client-bedrock-runtime";
import type { ChatModel } from "../../models/types.ts";
import type { ConverseInput } from "./schemas.ts";

export async function converse(
  model: ChatModel,
  modelId: string,
  request: ConverseInput,
): Promise<ConverseResponse> {
  const started = performance.now();
  const { text, inputTokens, outputTokens } = await model.converse(modelId, request);
  return {
    output: { message: { role: "assistant", content: [{ text }] } },
    stopReason: "end_turn",
    usage: { inputTokens, outputTokens, totalTokens: inputTokens + outputTokens },
    // AWS types it as a long
    metrics: { latencyMs: Math.round(performance.now() - started) },
  };
}
