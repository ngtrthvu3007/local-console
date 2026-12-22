import { z } from "zod";
import { addressOf } from "./address.ts";
import { LOCK_OPERATION_PREFIX, NOT_A_LOCK_MESSAGE, NOT_A_STATE_MESSAGE } from "./constants.ts";
import { resourceLink } from "./links.ts";

export type StateLock = {
  id: string;
  operation: string;
  who: string;
  version: string;
  created: Date;
  path: string;
};
export type ResourceRow = {
  address: string;
  mode: "managed" | "data";
  type: string;
  id?: string;
  region?: string;
  href?: string;
};
export type StateOutput = { name: string; sensitive: boolean };
type ParsedState =
  | { encrypted: true }
  | {
      encrypted: false;
      terraformVersion: string;
      serial: number;
      resources: ResourceRow[];
      outputs: StateOutput[];
    };
export type StateListRow = {
  bucket: string;
  key: string;
  workspace: string;
  hasState: boolean;
  lastModified?: Date;
  lock?: StateLock;
  lockError?: string;
};
export type StateDetail = {
  bucket: string;
  key: string;
  workspace: string;
  state?: ParsedState;
  lock?: StateLock;
  lockError?: string;
};

/** An odd value in one attribute must not make the whole state unreadable. */
const optionalText = z.string().optional().catch(undefined);

const instanceSchema = z.object({
  index_key: z.union([z.string(), z.number()]).optional(),
  attributes: z.object({ id: optionalText, region: optionalText }).nullish().catch(undefined),
  identity: z.object({ region: optionalText }).nullish().catch(undefined),
});

const resourceSchema = z.object({
  module: z.string().optional(),
  mode: z.enum(["managed", "data"]),
  type: z.string(),
  name: z.string(),
  instances: z.array(instanceSchema).default([]),
});

const plainStateSchema = z.object({
  terraform_version: z.string(),
  serial: z.number(),
  resources: z.array(resourceSchema),
  outputs: z.record(z.string(), z.object({ sensitive: z.boolean().optional() })).default({}),
});

const encryptedStateSchema = z.object({
  encrypted_data: z.string(),
  encryption_version: z.string(),
});

const lockSchema = z.object({
  ID: z.string(),
  Operation: z.string(),
  Who: z.string(),
  Version: z.string(),
  Created: z.coerce.date(),
  Path: z.string(),
});

type PlainState = z.infer<typeof plainStateSchema>;
type StateResource = PlainState["resources"][number];

const rowsOf = (resource: StateResource): ResourceRow[] =>
  resource.instances.map((instance) => {
    const id = instance.attributes?.id;
    const region = instance.identity?.region ?? instance.attributes?.region;
    const isLinkable = resource.mode === "managed" && id !== undefined;

    return {
      address: addressOf(resource, instance.index_key),
      mode: resource.mode,
      type: resource.type,
      id,
      region,
      href: isLinkable ? resourceLink(resource.type, id) : undefined,
    };
  });

const readJson = (text: string, notJsonMessage: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(notJsonMessage);
  }
};

/** Copies only names, ids and regions out of the file, so no other attribute value and no output value can leave this function. */
export const parseState = (text: string): ParsedState => {
  const json = readJson(text, NOT_A_STATE_MESSAGE);

  if (encryptedStateSchema.safeParse(json).success) return { encrypted: true };

  const plain = plainStateSchema.safeParse(json);
  if (!plain.success) throw new Error(NOT_A_STATE_MESSAGE);

  return {
    encrypted: false,
    terraformVersion: plain.data.terraform_version,
    serial: plain.data.serial,
    resources: plain.data.resources.flatMap(rowsOf),
    outputs: Object.entries(plain.data.outputs).map(([name, output]) => ({
      name,
      sensitive: output.sensitive ?? false,
    })),
  };
};

/** A value that is not the prefix plus a name is kept, so another tool's lock still says what it wrote. */
export const lockOperationName = (operation: string): string => {
  const name = operation.startsWith(LOCK_OPERATION_PREFIX)
    ? operation.slice(LOCK_OPERATION_PREFIX.length)
    : "";

  return name ? name.toLowerCase() : operation;
};

export const parseLock = (text: string): StateLock => {
  const lock = lockSchema.safeParse(readJson(text, NOT_A_LOCK_MESSAGE));
  if (!lock.success) throw new Error(NOT_A_LOCK_MESSAGE);

  return {
    id: lock.data.ID,
    operation: lockOperationName(lock.data.Operation),
    who: lock.data.Who,
    version: lock.data.Version,
    created: lock.data.Created,
    path: lock.data.Path,
  };
};
