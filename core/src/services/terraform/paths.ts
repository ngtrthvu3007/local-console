import { fillPath, servicePath } from "#shared/utils/paths.ts";
import { TERRAFORM_SERVICE_ID } from "./constants.ts";

export const TERRAFORM_ROUTE_PATTERNS = {
  states: "states",
  /** The key goes in one encoded segment: it holds "/" (folders, "env:/<workspace>/"). */
  state: "states/:bucket/:key",
} as const;

const fullPath = servicePath(TERRAFORM_SERVICE_ID);

export const terraformRoutes = {
  states: fullPath(TERRAFORM_ROUTE_PATTERNS.states),
  state: (bucket: string, key: string) =>
    fillPath(fullPath(TERRAFORM_ROUTE_PATTERNS.state), { bucket, key }),
};
