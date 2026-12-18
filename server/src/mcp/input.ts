import { isRecord, MILLISECONDS_PER_SECOND } from "@localconsole/core/shared";
import { ATTRIBUTE_DATA_TYPES, attributeSchema } from "@localconsole/core/sns";
import { z } from "zod";
import { LIST_METHOD, MCP_PAGE_SIZE } from "./constants.ts";

const OFFSET_PATTERN = /^\d+$/;
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]*$/;
const TOKEN_ENCODING = "base64url";

export const NEXT_TOKEN_MESSAGE = "Use the nextToken of the previous page.";

const limit = z.int().min(1).max(MCP_PAGE_SIZE).optional();

export const pageShape = {
  limit,
  nextToken: z.string().regex(OFFSET_PATTERN, NEXT_TOKEN_MESSAGE).optional(),
};

export const awsPageShape = {
  limit,
  nextToken: z.string().optional(),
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

export const nameOf = (what: string) => z.string().trim().min(1, `Enter a ${what}.`);

/** Object or JSON text: core takes the same text the form would send. */
export const jsonInput = z
  .union([z.string(), z.record(z.string(), z.unknown())], "Send text or a JSON object.")
  .transform((value) => (typeof value === "string" ? value : JSON.stringify(value)));

const [STRING_TYPE, NUMBER_TYPE] = ATTRIBUTE_DATA_TYPES;

/** A list of { name, type?, value } or an object { name: value }, where a number becomes type Number. */
export const messageAttributesInput = z
  .union([
    z.array(attributeSchema),
    z.record(z.string(), z.union([z.string(), z.number()], "Send text or a number.")),
  ])
  .transform((attributes) =>
    Array.isArray(attributes)
      ? attributes
      : Object.entries(attributes).map(([name, value]) => ({
          name,
          type: typeof value === "number" ? NUMBER_TYPE : STRING_TYPE,
          value: String(value),
        })),
  )
  .describe(
    'Message attributes: an object like {"type":"paid","amount":5} (a number is sent as type Number) or a list of { name, type?, value }.',
  );

export const sentFields = <T extends object>(changes: T): Partial<T> =>
  Object.fromEntries(
    Object.entries(changes).filter(([, value]) => value !== undefined),
  ) as Partial<T>;

/** Read tools are grouped by method. list returns everything, so an identifier sent with it would be dropped. */
export const requiredUnlessList =
  (key: string) =>
  (values: { method: string } & Record<string, unknown>, context: z.RefinementCtx) => {
    const isList = values.method === LIST_METHOD;
    if (isList !== Boolean(values[key])) return;

    context.addIssue({
      code: "custom",
      path: [key],
      message: isList
        ? `Method ${LIST_METHOD} doesn't use ${key}: use another method.`
        : `Enter ${key} for method "${values.method}".`,
    });
  };

export function required<T>(value: T | undefined, name: string): T {
  if (value === undefined) throw new Error(`Enter ${name}.`);
  return value;
}

export const rowsOf = (record: Record<string, string>) =>
  Object.entries(record).map(([key, value]) => ({ key, value }));

type SettingValue = string | boolean;

/** Field → the values of the setting that use it. */
type FieldUses = Record<string, readonly SettingValue[]>;

const isLeftOut = (value: unknown) => value === false || !isPresent(value);

function unusedField(setting: string, uses: FieldUses, values: object) {
  const sent = new Map(Object.entries(values));
  if (sent.get(setting) === undefined) return undefined;

  const [field, allowed] =
    Object.entries(uses).find(
      ([name, settings]) =>
        !isLeftOut(sent.get(name)) && !settings.some((value) => value === sent.get(setting)),
    ) ?? [];

  return field && { field, message: `Set ${setting} to ${allowed?.join(" or ")} to use ${field}.` };
}

/** A form hides the fields its choice doesn't use. Sent here, they would be dropped without an error. */
export const onlyWith =
  (setting: string, uses: FieldUses) => (values: object, context: z.RefinementCtx) => {
    const unused = unusedField(setting, uses, values);
    if (unused) context.addIssue({ code: "custom", path: [unused.field], message: unused.message });
  };

/** onlyWith for a setting known only after reading the resource. */
export function refuseUnused(setting: string, uses: FieldUses, values: object) {
  const unused = unusedField(setting, uses, values);
  if (unused) throw new Error(unused.message);
}

/** A standard queue or topic drops them, so the order the caller wanted would not hold. */
export function refuseFifoFields({ groupId, dedupId }: { groupId?: string; dedupId?: string }) {
  const field = groupId ? "groupId" : dedupId && "dedupId";
  if (field) throw new Error(`${field} is for FIFO queues and topics only.`);
}

type InputNames = Record<string, string>;

const FORM_CHOICE_PREFIX = "Choose ";

/** A form says "Choose a function."; a caller has nothing to choose from, so the issue names the input to send. */
const renamedIssues = (issues: readonly z.core.$ZodIssue[], inputNames: InputNames) =>
  issues.map(({ path: [field, ...rest], message }) => {
    const input = field === undefined ? undefined : (inputNames[String(field)] ?? field);
    return {
      code: "custom" as const,
      path: input === undefined ? [] : [input, ...rest],
      message:
        input !== undefined && message.startsWith(FORM_CHOICE_PREFIX)
          ? `Send ${String(input)}.`
          : message,
      input: undefined,
    };
  });

/** inputNames maps a form field to the tool's input, so an error names what the caller sent. */
export function parseForm<S extends z.ZodType>(
  schema: S,
  values: unknown,
  inputNames: InputNames = {},
): z.output<S> {
  const result = schema.safeParse(values);
  if (!result.success) throw new z.ZodError(renamedIssues(result.error.issues, inputNames));
  return result.data;
}

/** A form starts with an empty name; a default the field itself refuses means the caller must send it. */
const withDefault = (field: z.ZodType, value: unknown) =>
  value !== undefined && field.safeParse(value).success ? field.prefault(value) : field;

// Core form schema + UI form defaults (agents send only the fields to change) + identifiers the form lacks.
// prefault applies defaults on the input side, so the form's transforms and refinements still run with the same messages
export function formInput<S extends z.ZodObject, E extends z.ZodRawShape>(
  schema: S,
  defaults: Partial<z.input<S>>,
  extra: E,
) {
  const base: z.ZodObject = schema;
  const prefaulted = Object.fromEntries(
    Object.entries(defaults).map(([key, value]) => [key, withDefault(base.shape[key], value)]),
  );
  const extended = base.safeExtend({ ...extra, ...prefaulted }).strict();

  // The shape is built at runtime so TypeScript loses the type; prefault doesn't change the output, so it is form + extra
  return extended as unknown as z.ZodType<z.output<S> & z.output<z.ZodObject<E>>>;
}

export function renamedFormInput<S extends z.ZodObject, E extends z.ZodRawShape>(
  schema: S,
  defaults: Partial<z.input<S>>,
  extra: E,
  renames: Record<string, { to: string; describe?: string; input?: z.ZodType }>,
) {
  const base: z.ZodObject = schema;
  const initial: Record<string, unknown> = defaults;
  const advertised = Object.fromEntries(
    Object.entries(base.shape).map(([key, shapeField]) => {
      const rename = renames[key];
      const field = withDefault(rename?.input ?? shapeField, initial[key]);

      return [rename?.to ?? key, rename?.describe ? field.describe(rename.describe) : field];
    }),
  );
  const inputNames = Object.fromEntries(Object.entries(renames).map(([key, { to }]) => [key, to]));
  const formNames = Object.fromEntries(Object.entries(renames).map(([key, { to }]) => [to, key]));
  const form = base.safeExtend(
    Object.fromEntries(Object.keys(extra).map((key) => [key, z.unknown().optional()])),
  );

  return z.strictObject({ ...advertised, ...extra }).transform((values, context) => {
    const result = form.safeParse(
      Object.fromEntries(
        Object.entries(values).map(([key, value]) => [formNames[key] ?? key, value]),
      ),
    );
    if (result.success) return result.data;

    context.issues.push(...renamedIssues(result.error.issues, inputNames));
    return z.NEVER;
  }) as unknown as z.ZodType<z.output<S> & z.output<z.ZodObject<E>>>;
}

type AliasMap = Record<string, string>;

function renameKeys(value: unknown, aliases: AliasMap): unknown {
  if (!isRecord(value)) return value;

  const renamed = { ...value };

  for (const [oldName, newName] of Object.entries(aliases)) {
    if (oldName in renamed) {
      if (!(newName in renamed)) renamed[newName] = renamed[oldName];
      delete renamed[oldName];
    }
  }

  return renamed;
}

export function withAliases<S extends z.ZodType>(
  schema: S,
  aliases: AliasMap,
  itemAliases: Record<string, AliasMap> = {},
) {
  return z.preprocess((input) => {
    const renamed = renameKeys(input, aliases);
    if (!isRecord(renamed)) return renamed;

    for (const [arrayKey, itemMap] of Object.entries(itemAliases)) {
      const items = renamed[arrayKey];
      if (Array.isArray(items)) renamed[arrayKey] = items.map((item) => renameKeys(item, itemMap));
    }

    return renamed;
  }, schema);
}

export const epochMsToIso = (epochMs?: number) =>
  epochMs === undefined ? undefined : new Date(epochMs).toISOString();

export const epochSecondsToIso = (seconds?: number) =>
  seconds === undefined ? undefined : epochMsToIso(seconds * MILLISECONDS_PER_SECOND);

const isPresent = (value: unknown) =>
  value !== undefined && value !== null && value !== "" && !(Array.isArray(value) && !value.length);

export const withoutEmpty = (fields: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(fields).filter(([, value]) => isPresent(value)));
