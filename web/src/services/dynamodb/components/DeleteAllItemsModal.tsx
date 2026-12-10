import { useState } from "react";
import { CONFIRM_DELETE, ConfirmModal } from "@shared/components/ConfirmModal.tsx";
import { notifyBulkOutcome } from "@shared/hooks/useNotify.ts";
import { pluralize } from "@localconsole/core/shared";
import type { IndexKeys } from "@localconsole/core/dynamodb";
import { useDeleteAllItems } from "../hooks/useItems.ts";

interface Props {
  table: string;
  keys: IndexKeys;
  onDismiss: () => void;
  onDone: () => void;
}

export function DeleteAllItemsModal({ table, keys, onDismiss, onDone }: Props) {
  const [deleted, setDeleted] = useState(0);
  const deleteAll = useDeleteAllItems(table, keys, setDeleted);

  const submit = () =>
    deleteAll.mutate(
      undefined,
      notifyBulkOutcome({
        success: (result) => `Deleted ${pluralize(result.count, "item")} from ${table}`,
        errorHeader: `Couldn't delete the items of ${table}`,
        then: onDone,
      }),
    );

  return (
    <ConfirmModal
      visible
      header={`Delete all items in ${table}?`}
      confirmText={CONFIRM_DELETE}
      actionText={deleteAll.isPending ? `Deleting… ${deleted} deleted` : "Delete all items"}
      loading={deleteAll.isPending}
      onConfirm={submit}
      onDismiss={onDismiss}
    >
      Deletes every item with Scan and BatchWriteItem. The table, its indexes, stream and TTL stay.
    </ConfirmModal>
  );
}
