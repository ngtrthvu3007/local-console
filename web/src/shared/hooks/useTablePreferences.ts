import { useState } from "react";
import { z } from "zod";
import type { CollectionPreferencesProps } from "@cloudscape-design/components/collection-preferences";
import { TABLE_PAGE_SIZE, TABLE_PAGE_SIZE_OPTIONS } from "../constants.ts";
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
  pageSize: number;
  contentDisplay: readonly ColumnDisplay[];
}

export function parseTablePreferences(
  raw: string | null,
  defaultPageSize = TABLE_PAGE_SIZE,
): TablePreferences {
  const defaults = { pageSize: defaultPageSize, contentDisplay: [] };
  const schema = z
    .object({
      pageSize: z
        .number()
        .refine((size) => TABLE_PAGE_SIZE_OPTIONS.includes(size))
        .catch(defaultPageSize),
      contentDisplay: z.array(z.object({ id: z.string(), visible: z.boolean() })).catch([]),
    })
    .catch(defaults);

  try {
    return schema.parse(JSON.parse(raw ?? "null"));
  } catch {
    return defaults;
  }
}

const columnDisplayOf = (saved: readonly ColumnDisplay[], ids: readonly string[]) => {
  const known = saved.filter((column) => ids.includes(column.id));
  const added = ids.filter((id) => !known.some((column) => column.id === id));

  return [...known, ...added.map((id) => ({ id, visible: true }))];
};

export function useTablePreferences(key: string, defaultPageSize = TABLE_PAGE_SIZE) {
  const storageKey = `${STORAGE_PREFIX}${key}`;
  const [saved, setSaved] = useState(() =>
    parseTablePreferences(readStorage(storageKey), defaultPageSize),
  );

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
      pageSize: saved.pageSize,
      contentDisplay: columns && columnDisplay(columns.map((column) => column.id)),
    },
    pageSizePreference: { title: PREFERENCES_TEXT.pageSize, options: pageSizeOptions },
    contentDisplayPreference: columns && { title: PREFERENCES_TEXT.columns, options: columns },
    onConfirm: ({ detail }) =>
      save({
        pageSize: detail.pageSize ?? saved.pageSize,
        contentDisplay: detail.contentDisplay ?? saved.contentDisplay,
      }),
  });

  return { pageSize: saved.pageSize, columnDisplay, preferencesProps };
}
