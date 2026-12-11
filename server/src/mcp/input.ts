import { z } from "zod";
import { LIST_METHOD, MCP_PAGE_SIZE } from "./constants.ts";

const OFFSET_PATTERN = /^\d+$/;
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]*$/;
const TOKEN_ENCODING = "base64url";

export const NEXT_TOKEN_MESSAGE = "Use the nextToken of the previous page.";

const limitShape = z.int().min(1).max(MCP_PAGE_SIZE).optional().describe("Items per page.");

export const pageShape = {
  limit: limitShape,
  nextToken: z
    .string()
    .regex(OFFSET_PATTERN, NEXT_TOKEN_MESSAGE)
    .optional()
    .describe("nextToken of the previous page."),
};

export const awsPageShape = {
  limit: limitShape,
  nextToken: z.string().optional().describe("nextToken of the previous page, sent back as is."),
};

export const tokenOf = (json: string): string => Buffer.from(json).toString(TOKEN_ENCODING);

export function jsonOfToken(token: string): string {
  if (!BASE64URL_PATTERN.test(token)) throw new Error(NEXT_TOKEN_MESSAGE);
  const json = Buffer.from(token, TOKEN_ENCODING).toString();
  try {
    JSON.parse(json);
  } catch {
    throw new Error(NEXT_TOKEN_MESSAGE);
  }
  return json;
}

// Read tools are grouped by method: every method except list needs an identifier (handlers rely on this for key!)
export const requiredUnlessList =
  (key: string) =>
  (values: { method: string } & Record<string, unknown>, context: z.RefinementCtx) => {
    if (values.method !== LIST_METHOD && !values[key])
      context.addIssue({
        code: "custom",
        path: [key],
        message: `Enter ${key} for method "${values.method}".`,
      });
  };

// Core form schema + UI form defaults (agents send only the fields to change) + identifiers the form lacks.
// prefault applies defaults on the input side, so the form's transforms and refinements still run with the same messages
export function formInput<S extends z.ZodObject, E extends z.ZodRawShape>(
  schema: S,
  defaults: Partial<z.input<S>>,
  extra: E,
) {
  const base: z.ZodObject = schema;
  const prefaulted = Object.fromEntries(
    Object.entries(defaults).map(([key, value]) => [key, base.shape[key].prefault(value)]),
  );
  const extended = base.safeExtend({ ...extra, ...prefaulted });

  // The shape is built at runtime so TypeScript loses the type; prefault doesn't change the output, so it is form + extra
  return extended as unknown as z.ZodType<z.output<S> & z.output<z.ZodObject<E>>>;
}
