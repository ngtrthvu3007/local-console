import { useEffect, useMemo, useState } from "react";
import { useWatch } from "react-hook-form";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import type { TableDescription } from "@aws-sdk/client-dynamodb";
import { FormFileUpload, FormRadioGroup } from "@shared/components/form/FormFields.tsx";
import { FormModal } from "@shared/components/form/FormModal.tsx";
import { formatBytes, pluralize, errorMessage } from "@localconsole/core/shared";
import { notifyBulkOutcome } from "@shared/hooks/useNotify.ts";
import { useZodForm } from "@shared/hooks/useZodForm.ts";
import {
  IMPORT_FILE_EXTENSION,
  IMPORT_MAX_BYTES,
  ITEM_FORMATS,
  ITEM_FORMAT_LABELS,
  parseImportText,
  type Item,
  keySchemaOf,
  indexKeysOf,
  importSchema,
  importTooLargeMessage,
} from "@localconsole/core/dynamodb";
import { useImportItems } from "../hooks/useItems.ts";

const FORMAT_ITEMS = [
  {
    value: ITEM_FORMATS.dynamodb,
    label: ITEM_FORMAT_LABELS.dynamodb,
    description: 'The format of Export, e.g. [{"pk": {"S": "user#1"}}]',
  },
  {
    value: ITEM_FORMATS.json,
    label: ITEM_FORMAT_LABELS.json,
    description: 'e.g. [{"pk": "user#1"}]',
  },
];

interface FileCheck {
  items?: Item[];
  error?: string;
}

interface Props {
  table: TableDescription;
  onDismiss: () => void;
}

// Validate the whole file before writing: one bad item means nothing is written
export function ImportModal({ table, onDismiss }: Props) {
  const tableName = table.TableName!;
  // Memoized per table: a new object each render would make the effect below re-read the file forever
  const keys = useMemo(() => keySchemaOf(table), [table]);
  const indexes = useMemo(() => indexKeysOf(table), [table]);
  const [written, setWritten] = useState(0);
  const importItems = useImportItems(tableName, keys, setWritten);
  const form = useZodForm(importSchema, { files: [], format: ITEM_FORMATS.dynamodb });
  const [files, format] = useWatch({ control: form.control, name: ["files", "format"] });
  const [check, setCheck] = useState<FileCheck>({});
  const file = files?.[0];

  useEffect(() => {
    if (!file) return setCheck({});
    // Reject a very large file up front instead of reading it: a few hundred MB hangs the tab
    if (file.size > IMPORT_MAX_BYTES) return setCheck({ error: importTooLargeMessage });
    let current = true;
    file
      .text()
      .then((text) => {
        if (current) setCheck({ items: parseImportText(text, format, keys, indexes) });
      })
      .catch((readError) => {
        if (current) setCheck({ error: errorMessage(readError) });
      });
    return () => {
      current = false;
    };
  }, [file, format, keys, indexes]);

  const items = check.items;
  const submit = form.handleSubmit(() => {
    if (!items) return;
    importItems.mutate(
      items,
      notifyBulkOutcome({
        success: (result) => `Imported ${pluralize(result.count, "item")} into ${tableName}`,
        errorHeader: "Couldn't import",
        then: onDismiss,
      }),
    );
  });

  const actionText = importItems.isPending
    ? `Importing ${written} of ${items?.length ?? 0}…`
    : items
      ? `Import ${pluralize(items.length, "item")}`
      : "Import";

  return (
    <FormModal
      header={`Import items into ${tableName}`}
      actionText={actionText}
      loading={importItems.isPending}
      disabled={!items}
      onSubmit={submit}
      onDismiss={onDismiss}
    >
      <FormFileUpload
        control={form.control}
        name='files'
        label='File'
        accept={IMPORT_FILE_EXTENSION}
        constraintText={`A JSON array of items, up to ${formatBytes(IMPORT_MAX_BYTES)}.`}
      />
      {check.error && <Box color='text-status-error'>{check.error}</Box>}
      <FormRadioGroup control={form.control} name='format' label='Format' items={FORMAT_ITEMS} />
      <Alert>Items with the same key as an existing item overwrite it.</Alert>
    </FormModal>
  );
}
