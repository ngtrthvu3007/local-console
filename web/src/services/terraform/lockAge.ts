import type { StateLock } from "@localconsole/core/terraform";
import { timeAgo } from "@shared/recentPages.ts";

export const lockAge = (lock: StateLock) => timeAgo(lock.created.getTime(), Date.now());

export const lockSummary = (lock: StateLock) =>
  `Locked by ${lock.who}, ${lock.operation}, ${lockAge(lock)}`;
