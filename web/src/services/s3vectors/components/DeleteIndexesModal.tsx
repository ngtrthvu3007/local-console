import Alert from "@cloudscape-design/components/alert";
import { BulkActionModal } from "@shared/components/modal";
import { useDeleteIndexes } from "../hooks/useIndexes.ts";

interface Props {
  bucket: string;
  indexes: readonly string[];
  onDismiss: () => void;
  onDone: () => void;
}

export function DeleteIndexesModal({ bucket, indexes, onDismiss, onDone }: Props) {
  return (
    <BulkActionModal
      mutation={useDeleteIndexes(bucket)}
      items={indexes}
      lines={indexes}
      noun='index'
      nouns='indexes'
      onDismiss={onDismiss}
      onDone={onDone}
    >
      <Alert type='warning'>
        Every vector in these indexes is deleted with them. This can&apos;t be undone.
      </Alert>
    </BulkActionModal>
  );
}
