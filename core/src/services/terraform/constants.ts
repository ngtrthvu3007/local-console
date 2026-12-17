import type { StateLock } from "./schemas.ts";

export const TERRAFORM_SERVICE_ID = "terraform";

export const STATE_KEY_SUFFIX = ".tfstate";
export const LOCK_KEY_SUFFIX = ".tflock";
export const WORKSPACE_PREFIX = "env:/";
export const DEFAULT_WORKSPACE = "default";

export const FRESH_LOCK_MINUTES = 15;
export const FRESH_LOCK_HINT = "an apply may still be running; ask the user before force unlock";

export const ENCRYPTED_STATE_MESSAGE = "Encrypted by OpenTofu: resources can't be shown";
export const NO_STATE_MESSAGE = "No state yet";
export const NOT_A_STATE_MESSAGE = "Not a Terraform state";
export const NOT_A_LOCK_MESSAGE = "Not a Terraform lock";
export const STATE_NOT_FOUND_MESSAGE = "State not found";
export const NOT_LOCKED_MESSAGE = "Not locked";

/** Leaves the new lock ID out on purpose: the caller must read the state again before it can unlock. */
export const lockChangedMessage = ({ who, operation, created }: StateLock) =>
  `Lock changed: now held by ${who} for ${operation} since ${created.toISOString()}. Read the state again and ask the user before unlocking.`;
