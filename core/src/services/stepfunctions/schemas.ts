import { z } from "zod";
import { jsonText } from "#shared/validation/schemas.ts";
import { byteLength } from "#shared/utils/format.ts";
import { EXECUTION_INPUT_MAX_BYTES, EXECUTION_NAME_MAX_LENGTH } from "./constants.ts";

export const INPUT_TOO_LARGE_MESSAGE = "Use at most 256 KB: AWS refuses a bigger input.";

export const startExecutionSchema = z.object({
  // Left empty, Floci generates a UUID
  name: z
    .string()
    .trim()
    .max(EXECUTION_NAME_MAX_LENGTH, `Must be at most ${EXECUTION_NAME_MAX_LENGTH} characters.`)
    .regex(
      /^[a-zA-Z0-9._-]*$/,
      "Use only letters, numbers, periods (.), hyphens (-) and underscores (_).",
    ),
  input: jsonText
    .min(1, "Enter the input.")
    .refine((text) => byteLength(text) <= EXECUTION_INPUT_MAX_BYTES, INPUT_TOO_LARGE_MESSAGE),
});
