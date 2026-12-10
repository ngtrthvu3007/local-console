const VERSION_PATTERN = /^\d+\.\d+\.\d+/;

export function isOlderVersion(version: string | undefined, minimum: string) {
  const numbers = version?.match(VERSION_PATTERN)?.[0];
  return numbers !== undefined && numbers.localeCompare(minimum, undefined, { numeric: true }) < 0;
}
