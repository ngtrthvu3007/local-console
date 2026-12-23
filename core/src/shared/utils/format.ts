import {
  KIBIBYTE,
  NOT_AVAILABLE,
  SECONDS_PER_DAY,
  SECONDS_PER_HOUR,
  SECONDS_PER_MINUTE,
} from "#shared/constants.ts";

const BYTE_UNITS = ["B", "KB", "MB", "GB", "TB"];
const SIZE_DECIMALS = 1;
// The Swedish locale prints dates as YYYY-MM-DD HH:mm:ss
const DATE_TIME_LOCALE = "sv-SE";

export function formatBytes(bytes?: number): string {
  if (bytes === undefined) return NOT_AVAILABLE;
  let amount = bytes;
  let unitIndex = 0;
  while (amount >= KIBIBYTE && unitIndex < BYTE_UNITS.length - 1) {
    amount /= KIBIBYTE;
    unitIndex++;
  }
  const value = unitIndex === 0 ? String(amount) : amount.toFixed(SIZE_DECIMALS);
  return `${value} ${BYTE_UNITS[unitIndex]}`;
}

export function containsText(values: readonly (string | null | undefined)[], text: string) {
  const query = text.toLowerCase();
  return values.some((value) => value?.toLowerCase().includes(query));
}

export const formatDate = (date?: Date | string | number) =>
  date ? new Date(date).toLocaleString(DATE_TIME_LOCALE) : NOT_AVAILABLE;

const MILLISECOND_DIGITS = 3;
export const formatDateMs = (date?: Date | string | number) =>
  date
    ? `${formatDate(date)}.${String(new Date(date).getMilliseconds()).padStart(MILLISECOND_DIGITS, "0")}`
    : NOT_AVAILABLE;

const TIME_ZONE_LOCALE = "en-US";
export const timeZoneLabel = (date = new Date(), timeZone?: string) =>
  new Intl.DateTimeFormat(TIME_ZONE_LOCALE, { timeZone, timeZoneName: "shortOffset" })
    .formatToParts(date)
    .find((part) => part.type === "timeZoneName")?.value ?? "";

export function formatTime(timestamp: number): string {
  if (!timestamp) return NOT_AVAILABLE;
  return new Date(timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

const ELLIPSIS = "…";
export const truncate = (text: string, length: number) =>
  text.length > length ? `${text.slice(0, length)}${ELLIPSIS}` : text;

// Counts UTF-8 bytes, as AWS limits do, not characters
const textEncoder = new TextEncoder();
export const byteLength = (text: string) => textEncoder.encode(text).length;

export const nounFor = (count: number, singular: string, pluralForm = `${singular}s`) =>
  count === 1 ? singular : pluralForm;

export const pluralize = (count: number, singular: string, pluralForm?: string) =>
  `${count} ${nounFor(count, singular, pluralForm)}`;

const DURATION_UNITS = [
  { seconds: SECONDS_PER_DAY, suffix: "d" },
  { seconds: SECONDS_PER_HOUR, suffix: "h" },
  { seconds: SECONDS_PER_MINUTE, suffix: "m" },
  { seconds: 1, suffix: "s" },
];
const DURATION_PARTS = 2;

export function formatDuration(totalSeconds: number): string {
  const first = DURATION_UNITS.findIndex((unit) => totalSeconds >= unit.seconds);
  if (first < 0) return `${totalSeconds}s`;
  let remaining = totalSeconds;
  return DURATION_UNITS.slice(first, first + DURATION_PARTS)
    .map((unit) => {
      const amount = Math.floor(remaining / unit.seconds);
      remaining -= amount * unit.seconds;
      return `${amount}${unit.suffix}`;
    })
    .join(" ");
}

/** AWS returns numeric attributes as text and leaves out the ones that aren't set. */
export const numberOf = (value?: string) => Number(value ?? 0);

export const listFormat = new Intl.ListFormat("en", { type: "conjunction" });
export const usedByText = (users: readonly string[]) =>
  users.length ? `Used by ${listFormat.format(users)}.` : undefined;

export const lines = (...parts: string[]) => parts.join("\n");

export interface Address {
  host: string;
  port: number;
}

export const addressText = (address: Address) => `${address.host}:${address.port}`;
