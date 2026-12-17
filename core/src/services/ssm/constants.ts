import { KIBIBYTE } from "#shared/constants.ts";

export const PARAMETER_NAME_PATTERN = /^[a-zA-Z0-9_.\-/]+$/;
export const PARAMETER_PATH_SEPARATOR = "/";

export const PARAMETER_TYPES = {
  String: { label: "String", description: "Any text, like a host name or a flag." },
  StringList: { label: "StringList", description: "Values separated by commas." },
  SecureString: {
    label: "SecureString",
    description: "Hidden in the console until you show it, like a password.",
  },
} as const;
export type ParameterType = keyof typeof PARAMETER_TYPES;
export const SECURE_STRING: ParameterType = "SecureString";
export const STRING_LIST: ParameterType = "StringList";

export const DELETE_PARAMETERS_BATCH = 10;

export const SSM_KEY_SERVICE = "ssm";

export const PARAMETER_VALUE_MAX_BYTES = 4 * KIBIBYTE;
