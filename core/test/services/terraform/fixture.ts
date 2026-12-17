import { readFileSync } from "node:fs";

export const fixture = (name: string) =>
  readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

export const STATE_FIXTURE = "terraform-1.17.2-state.json";
export const ENCRYPTED_FIXTURE = "opentofu-1.13.11-encrypted-state.json";
export const LOCK_FIXTURE = "terraform-1.17.2-lock.json";
export const LOCK_NO_STATE_FIXTURE = "opentofu-1.13.11-lock-no-state.json";
