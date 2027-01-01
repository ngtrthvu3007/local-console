import { z } from "zod";
import { IMAGE_FORMATS, MESSAGE_ROLES, SAMPLING_LIMITS } from "../../constants.ts";

const ONE_BLOCK_MESSAGE =
  "A content block holds one text or one image: anything else is not supported yet.";
const TOOL_USE_MESSAGE = "Tool use (toolConfig) is not supported yet.";

// A Converse block is a union, and its key says which kind it is
const contentBlockSchema = z
  .strictObject(
    {
      text: z.string().optional(),
      image: z
        .object({ format: z.enum(IMAGE_FORMATS), source: z.object({ bytes: z.base64() }) })
        .optional(),
    },
    {
      error: (issue) =>
        issue.code === "unrecognized_keys"
          ? `${issue.keys.join(", ")} is not supported yet.`
          : undefined,
    },
  )
  .refine((block) => Object.keys(block).length === 1, ONE_BLOCK_MESSAGE);

const samplingSchema = z.number().min(SAMPLING_LIMITS.min).max(SAMPLING_LIMITS.max).optional();

// Fields the stub doesn't use, like system, are accepted and dropped
export const converseSchema = z.object({
  // zod reports problems in key order, and only the first ones are listed
  toolConfig: z.never({ error: TOOL_USE_MESSAGE }).optional(),
  messages: z
    .array(z.object({ role: z.enum(MESSAGE_ROLES), content: z.array(contentBlockSchema).min(1) }))
    .min(1),
  inferenceConfig: z.object({ temperature: samplingSchema, topP: samplingSchema }).optional(),
});

export type ConverseInput = z.infer<typeof converseSchema>;
