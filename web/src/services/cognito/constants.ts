import { USER_STATUSES as CORE_USER_STATUSES } from "@localconsole/core/cognito";
import type { StatusStyles } from "@shared/components/StatusBadge.tsx";

const STATUS_TYPES: Record<string, StatusStyles[string]["type"]> = {
  UNCONFIRMED: "pending",
  CONFIRMED: "success",
  FORCE_CHANGE_PASSWORD: "pending",
  RESET_REQUIRED: "warning",
  EXTERNAL_PROVIDER: "info",
};

export const USER_STATUSES: StatusStyles = Object.fromEntries(
  CORE_USER_STATUSES.flatMap(({ key, label }) =>
    key in STATUS_TYPES ? [[key, { label, type: STATUS_TYPES[key] }]] : [],
  ),
);
export const GROUP_GENERAL_COLUMNS = 3;
export const CLIENT_GENERAL_COLUMNS = 3;
export const USER_PASSWORD_AUTH_ALERT =
  "Enable ALLOW_USER_PASSWORD_AUTH on this client to test sign-in.";
