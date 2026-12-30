import { EDITABLE_SOURCES, isViewOnly, type TriggerRow } from "@localconsole/core/lambda";

// The selection holds the row as it was clicked: read the latest copy, and drop it once view-only
export const selectedTrigger = (rows: TriggerRow[], selected: TriggerRow | undefined) =>
  rows.find((row) => row.id === selected?.id && !isViewOnly(row));

export const editableMappingId = (row: TriggerRow | undefined) =>
  row && EDITABLE_SOURCES.includes(row.source) ? row.mapping?.UUID : undefined;
