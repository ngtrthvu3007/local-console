import type { Parameter } from "@aws-sdk/client-ssm";
import { z } from "zod";
import { awsManagedAlias } from "#services/kms/keys.ts";
import { kmsKeyIdSchema } from "#services/kms/schemas.ts";
import { enumOfKeys } from "#shared/validation/schemas.ts";
import { byteLength } from "#shared/utils/format.ts";
import {
  PARAMETER_NAME_PATTERN,
  PARAMETER_PATH_SEPARATOR,
  PARAMETER_TYPES,
  PARAMETER_VALUE_MAX_BYTES,
  SSM_KEY_SERVICE,
} from "./constants.ts";

const NAME_CHARACTERS_MESSAGE = "Use only letters, numbers and _ . - /";
export const PATH_START_MESSAGE = "A path starts with /.";
export const VALUE_TOO_LARGE_MESSAGE = "Use at most 4 KB: AWS refuses a bigger value.";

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
    value: z
      .string()
      .min(1, "Enter a value.")
      .refine((text) => byteLength(text) <= PARAMETER_VALUE_MAX_BYTES, VALUE_TOO_LARGE_MESSAGE),
    keyId: kmsKeyIdSchema,
  });

export type ParameterForm = z.input<ReturnType<typeof parameterSchema>>;

export const PARAMETER_DEFAULTS: ParameterForm = {
  name: "",
  description: "",
  type: "String",
  value: "",
  keyId: "",
};

export const parameterFormValues = (
  name: string,
  details: { parameter: Parameter; description: string; keyId: string },
): ParameterForm => ({
  name,
  description: details.description,
  type: details.parameter.Type ?? PARAMETER_DEFAULTS.type,
  value: details.parameter.Value ?? PARAMETER_DEFAULTS.value,
  keyId:
    details.keyId === awsManagedAlias(SSM_KEY_SERVICE) ? PARAMETER_DEFAULTS.keyId : details.keyId,
});
