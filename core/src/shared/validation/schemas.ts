import { z } from "zod";
import { FIFO_SUFFIX } from "#shared/constants.ts";
import { jsonError, jsonObjectError } from "#shared/utils/json.ts";

interface WholeNumberRange {
  min: number;
  max?: number;
}

export const enumOfKeys = <T extends string>(record: Record<T, unknown>) =>
  z.enum(Object.keys(record) as [T, ...T[]]);

// Input của Cloudscape luôn trả chuỗi; không dùng z.coerce vì "" thành 0
export function isWholeNumberIn(text: string, { min, max = Infinity }: WholeNumberRange) {
  const value = Number(text);
  return text !== "" && Number.isInteger(value) && value >= min && value <= max;
}

export const wholeNumberIn = (range: Required<WholeNumberRange>, unit?: string) =>
  z
    .string()
    .trim()
    .refine(
      (text) => isWholeNumberIn(text, range),
      `Enter a whole number from ${range.min} to ${range.max}${unit ? ` ${unit}` : ""}.`,
    )
    .transform(Number);

export const optionalWholeNumber = (range: WholeNumberRange, message: string) =>
  z
    .string()
    .trim()
    .refine((text) => !text || isWholeNumberIn(text, range), message)
    .transform((text) => (text ? Number(text) : undefined));

const checkedText = (check: (text: string) => string | undefined) =>
  z
    .string()
    .trim()
    .superRefine((text, context) => {
      const message = check(text);
      if (message) context.addIssue({ code: "custom", message });
    });

export const jsonText = checkedText(jsonError);
export const jsonObjectText = checkedText(jsonObjectError);

export const nameText = (
  label: string,
  maxLength: number,
  pattern: RegExp,
  patternMessage: string,
) =>
  z
    .string()
    .trim()
    .min(1, `Enter ${label}.`)
    .max(maxLength, `Must be at most ${maxLength} characters.`)
    .regex(pattern, patternMessage);

const LOWERCASE_NAME = /^[a-z][a-z0-9-]*$/;
const DOUBLE_HYPHEN = "--";
const HYPHEN = "-";

// Tên kiểu RDS identifier / ElastiCache cluster: chữ thường, số, "-"; không "--", không kết thúc bằng "-"
export const lowercaseName = (label: string, maxLength: number) =>
  nameText(
    label,
    maxLength,
    LOWERCASE_NAME,
    "Start with a letter; use lowercase letters, numbers and hyphens.",
  )
    .refine((name) => !name.includes(DOUBLE_HYPHEN), "Can't contain two hyphens in a row.")
    .refine((name) => !name.endsWith(HYPHEN), "Can't end with a hyphen.");

// Trùng với một dòng phía trên; dòng xuất hiện đầu tiên không tính là trùng
export const isDuplicateAt = <T>(values: readonly T[], index: number) =>
  values.indexOf(values[index]) !== index;

const FIFO_BASE_NAME = /^[a-zA-Z0-9_-]+$/;

// Tên queue SQS / topic SNS: FIFO bắt buộc có đuôi .fifo, Standard không được có
export function fifoNameIssue(noun: string, name: string, fifo: boolean, maxLength: number) {
  if (!name) return `Enter a ${noun} name.`;
  if (name.length > maxLength) return `Must be at most ${maxLength} characters.`;
  const fifoName = name.endsWith(FIFO_SUFFIX);
  if (fifo && !fifoName) return `A FIFO ${noun} name must end with ${FIFO_SUFFIX}.`;
  if (!fifo && fifoName) return `Only FIFO ${noun} names end with ${FIFO_SUFFIX}.`;
  const baseName = fifoName ? name.slice(0, -FIFO_SUFFIX.length) : name;
  if (!FIFO_BASE_NAME.test(baseName))
    return "Use only letters, numbers, hyphens (-) and underscores (_).";
  return undefined;
}

export type AddIssue = (path: string | (string | number)[], message: string) => void;

// addIssue của superRefine gọn lại thành (ô, lỗi); ô là tên field hoặc path đầy đủ
export const issueAdder =
  (context: z.RefinementCtx): AddIssue =>
  (path, message) =>
    context.addIssue({ code: "custom", path: Array.isArray(path) ? path : [path], message });
