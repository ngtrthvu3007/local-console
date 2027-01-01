import { CHARACTERS_PER_TOKEN, STUB_TEXT_PREFIX } from "../constants.ts";
import type { ChatModel } from "./types.ts";

// A rough count: no model runs, so there is no tokenizer
const countTokens = (text: string) => Math.max(1, Math.ceil(text.length / CHARACTERS_PER_TOKEN));

export const stubModel: ChatModel = {
  mode: "stub",
  async converse(modelId, { messages }) {
    const text = `${STUB_TEXT_PREFIX} for model=${modelId}`;
    const input = messages.flatMap(({ content }) => content.map((block) => block.text)).join("");
    return { text, inputTokens: countTokens(input), outputTokens: countTokens(text) };
  },
};
