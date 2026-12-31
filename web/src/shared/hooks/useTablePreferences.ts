import { useState } from "react";
import { z } from "zod";
import type { CollectionPreferencesProps } from "@cloudscape-design/components/collection-preferences";
import { TABLE_PAGE_SIZE_OPTIONS } from "../constants.ts";
import { usePageSize } from "../settings.ts";
import { readStorage, writeStorage } from "../storage.ts";

const STORAGE_PREFIX = "localconsole:table:";

const PREFERENCES_TEXT = {
  title: "Preferences",
  confirm: "Confirm",
  cancel: "Cancel",
  pageSize: "Page size",
  columns: "Columns",
};

const pageSizeOptions = TABLE_PAGE_SIZE_OPTIONS.map((value) => ({
  value,
  label: `${value} items`,
}));

type ColumnDisplay = CollectionPreferencesProps.ContentDisplayItem;

interface TablePreferences {
  // Missing: the table follows Settings
  pageSize?: number;
  contentDisplay: readonly ColumnDisplay[];
}

export function parseTablePreferences(raw: string | null): TablePreferences {
  const defaults = { contentDisplay: [] };
  const schema = z
    .object({
      pageSize: z
        .number()
        .refine((size) => TABLE_PAGE_SIZE_OPTIONS.includes(size))
        .optional()
        .catch(undefined),
      contentDisplay: z.array(z.object({ id: z.string(), visible: z.boolean() })).catch([]),
    })
    .catch(defaults);

  try {
    return schema.parse(JSON.parse(raw ?? "null"));
  } catch {
    return defaults;
  }
}

export const ownPageSize = (chosen: number, defaultSize: number) =>
  chosen === defaultSize ? undefined : chosen;

const columnDisplayOf = (saved: readonly ColumnDisplay[], ids: readonly string[]) => {
  const known = saved.filter((column) => ids.includes(column.id));
  const added = ids.filter((id) => !known.some((column) => column.id === id));

  return [...known, ...added.map((id) => ({ id, visible: true }))];
};

export function useTablePreferences(key: string) {
  const storageKey = `${STORAGE_PREFIX}${key}`;
  const [saved, setSaved] = useState(() => parseTablePreferences(readStorage(storageKey)));
  const defaultSize = usePageSize();
  const pageSize = saved.pageSize ?? defaultSize;

  const columnDisplay = (ids: readonly string[]) => columnDisplayOf(saved.contentDisplay, ids);

  const save = (next: TablePreferences) => {
    writeStorage(storageKey, JSON.stringify(next));
    setSaved(next);
  };

  const preferencesProps = (
    columns?: readonly CollectionPreferencesProps.ContentDisplayOption[],
  ): CollectionPreferencesProps => ({
    title: PREFERENCES_TEXT.title,
    confirmLabel: PREFERENCES_TEXT.confirm,
    cancelLabel: PREFERENCES_TEXT.cancel,
    preferences: {
      pageSize,
      contentDisplay: columns && columnDisplay(columns.map((column) => column.id)),
    },
    pageSizePreference: { title: PREFERENCES_TEXT.pageSize, options: pageSizeOptions },
    contentDisplayPreference: columns && { title: PREFERENCES_TEXT.columns, options: columns },
    onConfirm: ({ detail }) =>
      save({
        pageSize: ownPageSize(detail.pageSize ?? pageSize, defaultSize),
        contentDisplay: detail.contentDisplay ?? saved.contentDisplay,
      }),
  });

  return { pageSize, columnDisplay, preferencesProps };
}
