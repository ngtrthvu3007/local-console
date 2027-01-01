import type { ServiceDefinition } from "../registry.ts";

type Rankable = { id: string; name: string; fullName: string; description: string };

const PREFIX_PATTERN = /^(aws|amazon)\s+/i;
const MIN_DESCRIPTION_QUERY = 2;
const MIN_PAGES_LINKS = 2;
const NO_MATCH = Infinity;
const RANK = { name: 0, fullName: 1, word: 2, contains: 3 };

const startsWord = (text: string, query: string) =>
  text.split(/\s+/).some((word) => word.startsWith(query));

// Full names are matched without their prefix, so a typed prefix has to go too
const toQuery = (text: string) => text.trim().replace(PREFIX_PATTERN, "").toLowerCase();

function rankOf(item: Rankable, query: string, description: boolean) {
  const name = item.name.toLowerCase();
  const full = item.fullName.replace(PREFIX_PATTERN, "").toLowerCase();
  if (name.startsWith(query)) return RANK.name;
  if (full.startsWith(query)) return RANK.fullName;
  if (startsWord(name, query) || startsWord(full, query)) return RANK.word;
  if (name.includes(query) || full.includes(query)) return RANK.contains;
  if (
    description &&
    query.length >= MIN_DESCRIPTION_QUERY &&
    item.description.toLowerCase().includes(query)
  )
    return RANK.contains;

  return NO_MATCH;
}

function sortByRank<T>(entries: T[], rank: (entry: T) => number, isPinned: (entry: T) => boolean) {
  return entries
    .map((entry, index) => ({ entry, index, rank: rank(entry) }))
    .filter((scored) => scored.rank !== NO_MATCH)
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        Number(isPinned(b.entry)) - Number(isPinned(a.entry)) ||
        a.index - b.index,
    )
    .map((scored) => scored.entry);
}

export function rankServices<T extends Rankable>(
  items: T[],
  text: string,
  pinnedIds: string[],
): T[] {
  const query = toQuery(text);

  return sortByRank(
    items,
    (item) => rankOf(item, query, true),
    (item) => pinnedIds.includes(item.id),
  );
}

export function matchPages<T extends Pick<ServiceDefinition, "id" | "navigation"> & Rankable>(
  items: T[],
  text: string,
) {
  const query = toQuery(text);
  const pages = items
    .filter((service) => service.navigation.length >= MIN_PAGES_LINKS)
    .flatMap((service) => service.navigation.map((link) => ({ service, link })));

  return sortByRank(
    pages,
    ({ service, link }) =>
      rankOf({ ...service, name: link.text, fullName: link.text }, query, false),
    () => false,
  );
}
