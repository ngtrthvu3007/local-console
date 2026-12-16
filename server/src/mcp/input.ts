import { busNotFoundMessage, type AddableTargetKind } from "@localconsole/core/eventbridge";
import { MILLISECONDS_PER_SECOND } from "@localconsole/core/shared";
import { z } from "zod";
import { ARN_PREFIX, LIST_METHOD, MCP_PAGE_SIZE } from "./constants.ts";
import type { Services } from "./services.ts";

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

export const sentFields = <T extends object>(changes: T): Partial<T> =>
  Object.fromEntries(
    Object.entries(changes).filter(([, value]) => value !== undefined),
  ) as Partial<T>;

// Read tools are grouped by method: every method except list needs an identifier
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

export function required<T>(value: T | undefined, name: string): T {
  if (value === undefined) throw new Error(`Enter ${name}.`);
  return value;
}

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

export function renamedFormInput<S extends z.ZodObject, E extends z.ZodRawShape>(
  schema: S,
  defaults: Partial<z.input<S>>,
  extra: E,
  renames: Record<string, { to: string; describe?: string }>,
) {
  const base: z.ZodObject = schema;
  const initial: Record<string, unknown> = defaults;
  const advertised = Object.fromEntries(
    Object.entries(base.shape).map(([key, field]) => {
      const withDefault = key in initial ? field.prefault(initial[key]) : field;
      const rename = renames[key];

      return [
        rename?.to ?? key,
        rename?.describe ? withDefault.describe(rename.describe) : withDefault,
      ];
    }),
  );
  const formNames = Object.fromEntries(Object.entries(renames).map(([key, { to }]) => [to, key]));

  const isStrict = base._zod.def.catchall instanceof z.ZodNever;
  const advertisedShape = { ...advertised, ...extra };
  const passedOn = Object.fromEntries(
    Object.keys(extra).map((key) => [key, z.unknown().optional()]),
  );

  return (isStrict ? z.strictObject(advertisedShape) : z.object(advertisedShape))
    .transform((values) =>
      Object.fromEntries(
        Object.entries(values).map(([key, value]) => [formNames[key] ?? key, value]),
      ),
    )
    .pipe(base.safeExtend(passedOn)) as unknown as z.ZodType<
    z.output<S> & z.output<z.ZodObject<E>>
  >;
}

type AliasMap = Record<string, string>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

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

export const containsText = (text: string | undefined, search: string) =>
  (text ?? "").toLowerCase().includes(search.toLowerCase());

export const withoutEmpty = (fields: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(fields).filter(([, value]) => isPresent(value)));

const ARN_OF_NAME = {
  lambda: async ({ lambda }: Services, name: string) =>
    (await lambda.getFunction(name)).Configuration!.FunctionArn!,
  sqs: async ({ sqs }: Services, name: string) => (await sqs.getQueue(name)).arn,
  sns: async ({ sns }: Services, name: string) => (await sns.getTopic(name)).arn,
  eventbus: async ({ eventbridge }: Services, name: string) => {
    const bus = (await eventbridge.listBuses()).find((candidate) => candidate.name === name);
    if (!bus) throw new Error(busNotFoundMessage(name));
    return bus.arn;
  },
  stepfunctions: async ({ stepfunctions }: Services, name: string) =>
    (await stepfunctions.getStateMachine(name)).arn,
  ecs: async ({ ecs }: Services, name: string) => {
    const cluster = await ecs.getCluster(name);
    if (!cluster?.clusterArn) throw new Error(`Cluster ${name} not found.`);
    return cluster.clusterArn;
  },
} satisfies Record<AddableTargetKind, unknown>;

export const toArn = async (
  services: Services,
  kind: keyof typeof ARN_OF_NAME,
  value: string,
): Promise<string> => (value.startsWith(ARN_PREFIX) ? value : ARN_OF_NAME[kind](services, value));
