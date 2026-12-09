import type { Request } from "express";
import { z } from "zod";
import { REGION_HEADER, REGIONS } from "./constants.ts";

const regionHeader = z.enum(REGIONS).optional();

export function byRequestRegion<T>(create: (region: string) => T, defaultRegion: string) {
  const created = new Map<string, T>();

  return (request: Request): T => {
    const region = regionHeader.parse(request.get(REGION_HEADER)) ?? defaultRegion;
    const existing = created.get(region);
    if (existing) return existing;
    const value = create(region);
    created.set(region, value);
    return value;
  };
}
