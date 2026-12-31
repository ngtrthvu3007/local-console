import {
  KIBIBYTE,
  NOT_AVAILABLE,
  SECONDS_PER_DAY,
  SECONDS_PER_HOUR,
  SECONDS_PER_MINUTE,
  UTC,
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

const TIME_ZONE_LOCALE = "en-US";
const offsetFormat = (timeZone?: string) =>
  new Intl.DateTimeFormat(TIME_ZONE_LOCALE, { timeZone, timeZoneName: "shortOffset" });
const offsetText = (format: Intl.DateTimeFormat, date: Date) =>
  format.formatToParts(date).find((part) => part.type === "timeZoneName")?.value ?? "";

export const timeZoneLabel = (date = new Date(), timeZone?: string) =>
  offsetText(offsetFormat(timeZone), date);

// Only the web UI sets it: the MCP server keeps the machine's time
let displayZone:
  { name: string; dateTime: Intl.DateTimeFormat; offset: Intl.DateTimeFormat } | undefined;

// The formatters are made once: a log page prints thousands of dates, and making one is slow
export const setDisplayTimeZone = (name?: string) => {
  displayZone = name
    ? {
        name,
        dateTime: new Intl.DateTimeFormat(DATE_TIME_LOCALE, {
          dateStyle: "short",
          timeStyle: "medium",
          timeZone: name,
        }),
        offset: offsetFormat(name),
      }
    : undefined;
};

export const displayZoneLabel = () => displayZone?.name ?? timeZoneLabel();

const zoneSuffix = (date: Date) => {
  if (!displayZone) return "";
  return ` ${displayZone.name === UTC ? UTC : offsetText(displayZone.offset, date)}`;
};

const dateText = (value: Date | string | number, milliseconds = "") => {
  const date = new Date(value);
  // Intl throws on an invalid date, toLocaleString doesn't
  return displayZone && !Number.isNaN(date.getTime())
    ? `${displayZone.dateTime.format(date)}${milliseconds}${zoneSuffix(date)}`
    : `${date.toLocaleString(DATE_TIME_LOCALE)}${milliseconds}`;
};

export const formatDate = (date?: Date | string | number) =>
  date ? dateText(date) : NOT_AVAILABLE;

const MILLISECOND_DIGITS = 3;
export const formatDateMs = (date?: Date | string | number) =>
  date
    ? dateText(
        date,
        `.${String(new Date(date).getMilliseconds()).padStart(MILLISECOND_DIGITS, "0")}`,
      )
    : NOT_AVAILABLE;

export function formatTime(timestamp: number): string {
  if (!timestamp) return NOT_AVAILABLE;
  const date = new Date(timestamp);
  const time = date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: displayZone?.name,
  });
  return `${time}${zoneSuffix(date)}`;
}

const ELLIPSIS = "…";
export const truncate = (text: string, length: number) =>
  text.length > length ? `${text.slice(0, length)}${ELLIPSIS}` : text;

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

// AWS returns numeric attributes as text and leaves out the ones that aren't set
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
