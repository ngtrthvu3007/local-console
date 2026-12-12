import type { StateLock } from "@localconsole/core/terraform";

const MS_PER_MINUTE = 60_000;

export const lockAgeMinutes = (lock: StateLock, now = new Date()) =>
  Math.max(0, Math.floor((now.getTime() - lock.created.getTime()) / MS_PER_MINUTE));

export const lockSummary = (lock: StateLock) =>
  `Locked by ${lock.who}, ${lock.operation}, ${lockAgeMinutes(lock)} min ago`;
