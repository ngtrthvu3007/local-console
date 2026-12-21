export const MIN_RESOURCE_QUERY = 2;
export const MAX_RESOURCE_RESULTS = 8;
export const RESOURCE_SEARCH_STALE_MS = 30_000;

export type FoundResource = { serviceId: string; name: string; kind: string; href: string };

export type ResourceLister = {
  serviceId: string;
  list: (region: string) => Promise<FoundResource[]>;
};

/** Matches the name only: the kind would bring every queue back for "queue". */
export function rankResources(resources: readonly FoundResource[], text: string): FoundResource[] {
  const query = text.trim().toLowerCase();
  const startsWith: FoundResource[] = [];
  const contains: FoundResource[] = [];

  for (const resource of resources) {
    const name = resource.name.toLowerCase();
    if (name.startsWith(query)) startsWith.push(resource);
    else if (name.includes(query)) contains.push(resource);
  }

  return [...startsWith, ...contains].slice(0, MAX_RESOURCE_RESULTS);
}

/** A lister that fails (service off, wrong broker password) drops out without hiding the others. */
export async function loadResources(
  listers: readonly ResourceLister[],
  region: string,
  skipServiceIds: ReadonlySet<string>,
): Promise<FoundResource[]> {
  const results = await Promise.allSettled(
    listers.flatMap((lister) =>
      skipServiceIds.has(lister.serviceId) ? [] : [lister.list(region)],
    ),
  );

  return results.flatMap((result) => (result.status === "fulfilled" ? result.value : []));
}
