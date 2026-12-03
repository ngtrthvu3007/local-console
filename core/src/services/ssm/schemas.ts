import { z } from "zod";
import { kmsKeyIdSchema } from "#services/kms/schemas.ts";
import { enumOfKeys } from "#shared/validation/schemas.ts";
import { PARAMETER_NAME_PATTERN, PARAMETER_PATH_SEPARATOR, PARAMETER_TYPES } from "./constants.ts";

const parameterName = z
  .string()
  .trim()
  .min(1, "Enter a parameter name.")
  .regex(PARAMETER_NAME_PATTERN, "Use only letters, numbers and _ . - /")
  .refine(
    (name) => !name.includes(PARAMETER_PATH_SEPARATOR) || name.startsWith(PARAMETER_PATH_SEPARATOR),
    "A name with / must start with /.",
  );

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
