import { z } from "zod";
import {
  ENCRYPTED_STATE_MESSAGE,
  FRESH_LOCK_HINT,
  isFreshLock,
  LOCK_KEY_SUFFIX,
  NO_STATE_MESSAGE,
  type ResourceRow,
  type StateDetail,
  type StateLock,
  STATE_KEY_SUFFIX,
  TERRAFORM_SERVICE_ID,
  terraformRoutes,
} from "@localconsole/core/terraform";
import { errorMessage } from "@localconsole/core/shared";
import { APP_DATA_WARNING, GET_METHOD, LIST_METHOD } from "../constants.ts";
import { pageShape, required, requiredUnlessList } from "../input.ts";
import { ok, page } from "../result.ts";
import { defineTool, DESTROYS, READ_ONLY, type ToolContext, type ToolGroup } from "../tool.ts";

const RESOURCES_METHOD = "resources";
const MANAGED_MODE = "managed";
const WRONG_KEY_MESSAGE = `Send the state key, which ends with ${STATE_KEY_SUFFIX}, like app/terraform${STATE_KEY_SUFFIX}.`;
const otherRegionsHint = (region: string) =>
  `Resources in other regions have no consoleUrl: this server uses ${region}. Switch region in the console to open them.`;

const bucketField = z.string().trim().min(1).describe("Bucket that holds the state.");
const keyField = z
  .string()
  .trim()
  .min(1)
  .refine((key) => key.endsWith(STATE_KEY_SUFFIX), WRONG_KEY_MESSAGE)
  .describe(
    "Full object key from method list, like app/terraform.tfstate or env:/staging/app/terraform.tfstate.",
  );

const inRegion = (rowRegion: string | undefined, region: string) =>
  rowRegion === undefined || rowRegion === region;

const stateUrl = ({ consoleUrl }: ToolContext, bucket: string, key: string) =>
  consoleUrl(terraformRoutes.state(bucket, key));

const lockSummary = (lock: StateLock) => ({
  who: lock.who,
  operation: lock.operation,
  createdAt: lock.created.toISOString(),
});

const resourceRow = (context: ToolContext) => (row: ResourceRow) => ({
  address: row.address,
  mode: row.mode,
  type: row.type,
  id: row.id,
  region: row.region,
  ...(row.href &&
    inRegion(row.region, context.services.region) && {
      consoleUrl: context.consoleUrl(row.href),
    }),
});

/** A broken state can still be locked, and its lock ID is what terraform_force_unlock needs. */
async function stateOrLock(
  { services }: ToolContext,
  bucket: string,
  key: string,
): Promise<Partial<StateDetail> & { stateError?: string }> {
  try {
    return await services.terraform.getState(bucket, key);
  } catch (error) {
    const lock = await services.terraform.getLock(bucket, key).catch(() => undefined);
    if (!lock) throw error;

    return { lock, stateError: errorMessage(error) };
  }
}

const readState = defineTool({
  name: "terraform_read_state",
  description: `Reads Terraform and OpenTofu states kept in S3 (backend s3, keys ending in ${STATE_KEY_SUFFIX}). method list: every state in every bucket with workspace and lock; get: the lock with the lockId terraform_force_unlock needs, output names, resource counts, encrypted for OpenTofu state encryption; resources: address, type, id, region and console link of each resource. Never returns output values or attributes other than id and region. ${APP_DATA_WARNING}`,
  inputSchema: z
    .strictObject({
      method: z.enum([LIST_METHOD, GET_METHOD, RESOURCES_METHOD]),
      bucket: bucketField
        .optional()
        .describe("Bucket that holds the state. Required except for list."),
      key: keyField
        .optional()
        .describe(
          "Required except for list. Full object key from method list, like app/terraform.tfstate or env:/staging/app/terraform.tfstate.",
        ),
      ...pageShape,
    })
    .superRefine(requiredUnlessList("bucket"))
    .superRefine(requiredUnlessList("key")),
  annotations: READ_ONLY,
  handler: async ({ method, bucket, key, limit, nextToken }, context) => {
    const { terraform, region } = context.services;

    if (method === LIST_METHOD) {
      const { items, ...rest } = page(await terraform.listStates(), limit, nextToken);

      return ok(
        {
          ...rest,
          items: items.map((row) => ({
            bucket: row.bucket,
            key: row.key,
            workspace: row.workspace,
            ...(row.hasState ? { updatedAt: row.lastModified?.toISOString() } : { noState: true }),
            ...(row.lock && { lock: lockSummary(row.lock) }),
            ...(row.lockError && { lockError: row.lockError }),
          })),
        },
        context.consoleUrl(terraformRoutes.states),
      );
    }

    const name = required(bucket, "bucket");
    const path = required(key, "key");
    const url = stateUrl(context, name, path);
    const { state, lock, lockError, workspace, stateError } = await stateOrLock(
      context,
      name,
      path,
    );

    if (method === RESOURCES_METHOD) {
      if (!state) throw new Error(stateError ?? NO_STATE_MESSAGE);
      if (state.encrypted) throw new Error(ENCRYPTED_STATE_MESSAGE);
      const { items, ...rest } = page(state.resources, limit, nextToken);
      const rows = items.map(resourceRow(context));
      const hasOtherRegion = items.some((row) => !inRegion(row.region, region));

      return ok(
        { ...rest, items: rows, ...(hasOtherRegion && { hint: otherRegionsHint(region) }) },
        url,
      );
    }

    const fresh = lock !== undefined && isFreshLock(lock.created, new Date());

    return ok(
      {
        bucket: name,
        key: path,
        workspace,
        ...(!state && (stateError ? { stateError } : { noState: true })),
        ...(state?.encrypted && { encrypted: true }),
        ...(state &&
          !state.encrypted && {
            terraformVersion: state.terraformVersion,
            serial: state.serial,
            resourceCount: state.resources.filter((row) => row.mode === MANAGED_MODE).length,
            dataSourceCount: state.resources.filter((row) => row.mode !== MANAGED_MODE).length,
            outputs: state.outputs.map((output) => ({
              name: output.name,
              ...(output.sensitive && { sensitive: true }),
            })),
          }),
        ...(lock && { lock: { id: lock.id, ...lockSummary(lock) } }),
        ...(lockError && { lockError }),
        ...(fresh && { hint: FRESH_LOCK_HINT }),
      },
      url,
    );
  },
});

const forceUnlock = defineTool({
  name: "terraform_force_unlock",
  description: `Removes the lock file (<key>${LOCK_KEY_SUFFIX}) of a Terraform or OpenTofu state, like terraform force-unlock. Use it only when no apply is running: unlocking during an apply can break the state. Send lockId from terraform_read_state method get; a lock that changed is kept. Locks in a DynamoDB table (dynamodb_table) aren't handled.`,
  inputSchema: z.strictObject({
    bucket: bucketField,
    key: keyField,
    lockId: z
      .string()
      .trim()
      .min(1, "Enter lockId.")
      .describe("Lock ID from terraform_read_state get."),
  }),
  annotations: DESTROYS,
  handler: async ({ bucket, key, lockId }, context) => {
    await context.services.terraform.forceUnlock(bucket, key, lockId);

    return ok({ bucket, key, unlocked: true }, stateUrl(context, bucket, key));
  },
});

export const TERRAFORM_TOOLS: ToolGroup = {
  id: TERRAFORM_SERVICE_ID,
  tools: [readState, forceUnlock],
};
