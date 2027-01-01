import type { ConverseInput } from "../services/bedrock-runtime/schemas.ts";

export type ChatAnswer = { text: string; inputTokens: number; outputTokens: number };

export type ChatModel = {
  mode: "stub";
  converse(modelId: string, request: ConverseInput): Promise<ChatAnswer>;
};
