import { isRecord } from "#shared/utils/json.ts";

// The Python runtime joins multi-line logs (stack traces) with \r so CloudWatch keeps them as one event
const CARRIAGE_RETURNS = /\r\n?/g;
const LINE_BREAK = "\n";

export const logMessageText = (message = "") =>
  message.replace(CARRIAGE_RETURNS, LINE_BREAK).trimEnd();

const ERROR_LINE_PATTERN = /\bERROR\b|Traceback \(most recent call last\)|\b\w*Exception\b/;
const JSON_START = /[[{]/g;
const LEVEL_KEY = "level";
const ERROR_LEVEL = "error";

export function trailingJson(message = ""): { text: string; json: unknown } | undefined {
  const line = logMessageText(message);
  for (const { index } of line.matchAll(JSON_START)) {
    try {
      return { text: line.slice(0, index).trimEnd(), json: JSON.parse(line.slice(index)) };
    } catch {
      continue;
    }
  }
  return undefined;
}

const hasErrorLevel = (json: unknown) =>
  isRecord(json) &&
  typeof json[LEVEL_KEY] === "string" &&
  json[LEVEL_KEY].toLowerCase() === ERROR_LEVEL;

export function isErrorLine(message = "") {
  const trailing = trailingJson(message);
  return ERROR_LINE_PATTERN.test(trailing?.text ?? message) || hasErrorLevel(trailing?.json);
}
