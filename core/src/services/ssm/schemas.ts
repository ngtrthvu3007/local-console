import { z } from "zod";
import { kmsKeyIdSchema } from "#services/kms/schemas.ts";
import { enumOfKeys } from "#shared/validation/schemas.ts";
import { PARAMETER_NAME_PATTERN, PARAMETER_PATH_SEPARATOR, PARAMETER_TYPES } from "./constants.ts";

const NAME_CHARACTERS_MESSAGE = "Use only letters, numbers and _ . - /";
export const PATH_START_MESSAGE = "A path starts with /.";

const parameterName = z
  .string()
  .trim()
  .min(1, "Enter a parameter name.")
  .regex(PARAMETER_NAME_PATTERN, NAME_CHARACTERS_MESSAGE)
  .refine(
    (name) => !name.includes(PARAMETER_PATH_SEPARATOR) || name.startsWith(PARAMETER_PATH_SEPARATOR),
    "A name with / must start with /.",
  );

export const parameterPathSchema = z
  .string()
  .trim()
  .refine((path) => !path || path.startsWith(PARAMETER_PATH_SEPARATOR), PATH_START_MESSAGE)
  .refine((path) => !path || PARAMETER_NAME_PATTERN.test(path), NAME_CHARACTERS_MESSAGE);

// The name is locked when editing, so it isn't checked
export const parameterSchema = (editing: boolean) =>
  z.object({
    name: editing ? z.string() : parameterName,
    description: z.string().trim(),
    type: enumOfKeys(PARAMETER_TYPES),
    value: z.string().min(1, "Enter a value."),
    keyId: kmsKeyIdSchema,
  });

export type ParameterForm = z.input<ReturnType<typeof parameterSchema>>;
