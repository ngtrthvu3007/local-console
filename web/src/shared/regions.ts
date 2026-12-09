import { REGIONS } from "@server/constants.ts";

export const REGION_PROBE_LIST = [
  "us-east-1",
  "us-east-2",
  "us-west-1",
  "us-west-2",
  "eu-west-1",
  "eu-central-1",
  "ap-southeast-1",
  "ap-northeast-1",
];

export interface RegionCount {
  region: string;
  count: number;
}

export const selectableRegion = (value: string | null) =>
  REGIONS.find((region) => region === value) ?? null;

export function regionChange(
  requested: string | null,
  stored: string | null,
  serverRegion: string,
) {
  const next = requested === serverRegion ? null : requested;
  const unchanged = (next ?? serverRegion) === (stored ?? serverRegion);

  return unchanged ? undefined : next;
}

export const probeRegions = (current: string, serverRegion: string) =>
  [...new Set([serverRegion, ...REGION_PROBE_LIST])].filter((region) => region !== current);

export async function findInRegions(
  regions: string[],
  count: (region: string) => Promise<number>,
): Promise<RegionCount[]> {
  const counts = await Promise.all(
    regions.map(async (region) => ({ region, count: await count(region).catch(() => 0) })),
  );

  return counts.filter((entry) => entry.count > 0);
}
