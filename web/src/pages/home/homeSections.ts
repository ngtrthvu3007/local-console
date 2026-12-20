import type { ExpandableSectionProps } from "@cloudscape-design/components/expandable-section";
import type { NonCancelableCustomEvent } from "@cloudscape-design/components/interfaces";
import { createStoredStore } from "@shared/storage.ts";

const STORAGE_KEY = "localconsole:home-collapsed";
const HOME_SECTION_IDS = ["connect-app", "connect-agent"] as const;

export type HomeSectionId = (typeof HOME_SECTION_IDS)[number];

const isHomeSectionId = (value: unknown): value is HomeSectionId =>
  HOME_SECTION_IDS.some((id) => id === value);

/** Never saved or junk keeps every section open. No zod: main bundle. */
export function parseCollapsedSections(raw: string | null): HomeSectionId[] {
  try {
    const parsed: unknown = JSON.parse(raw ?? "[]");

    return Array.isArray(parsed) ? parsed.filter(isHomeSectionId) : [];
  } catch {
    return [];
  }
}

const collapsedStore = createStoredStore(STORAGE_KEY, parseCollapsedSections, JSON.stringify);

export function useHomeSection(id: HomeSectionId) {
  const collapsed = collapsedStore.use();

  return {
    defaultExpanded: !collapsed.includes(id),
    onChange: ({ detail }: NonCancelableCustomEvent<ExpandableSectionProps.ChangeDetail>) => {
      const others = collapsedStore.get().filter((other) => other !== id);
      collapsedStore.set(detail.expanded ? others : [...others, id]);
    },
  };
}
