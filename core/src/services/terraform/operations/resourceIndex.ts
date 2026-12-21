import type { S3Client } from "@aws-sdk/client-s3";
import { indexKey } from "#services/cloudformation/resourceIndex.ts";
import { TERRAFORM_INDEX_MAX_STATES } from "../constants.ts";
import { cloudformationTypeOf } from "../links.ts";
import { terraformRoutes } from "../paths.ts";
import type { StateDetail } from "../schemas.ts";
import { getState, listStates } from "./states.ts";

export type TerraformIndexEntry = { stateKey: string; address: string; stateHref: string };
export type TerraformIndex = Map<string, TerraformIndexEntry[]>;

export function terraformIndex(states: readonly StateDetail[], region: string): TerraformIndex {
  const index: TerraformIndex = new Map();

  for (const { bucket, key, state } of states) {
    if (state === undefined || state.encrypted) continue;

    for (const row of state.resources) {
      const type = cloudformationTypeOf(row.type);
      if (row.mode !== "managed" || row.id === undefined || type === undefined) continue;
      if (row.region !== undefined && row.region !== region) continue;

      const indexed = indexKey(type, row.id);
      const entry = {
        stateKey: key,
        address: row.address,
        stateHref: terraformRoutes.state(bucket, key),
      };
      index.set(indexed, [...(index.get(indexed) ?? []), entry]);
    }
  }

  return index;
}

/** Skips the whole index above the state limit and drops unreadable states, so a label can never break or slow a page. */
export async function loadIndex(s3: S3Client, region: string): Promise<TerraformIndex> {
  const rows = (await listStates(s3)).filter((row) => row.hasState);
  if (rows.length > TERRAFORM_INDEX_MAX_STATES) return new Map();

  const settled = await Promise.allSettled(rows.map((row) => getState(s3, row.bucket, row.key)));

  return terraformIndex(
    settled.flatMap((result) => (result.status === "fulfilled" ? [result.value] : [])),
    region,
  );
}
